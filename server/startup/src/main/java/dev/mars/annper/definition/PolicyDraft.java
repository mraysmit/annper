package dev.mars.annper.definition;

import dev.mars.annper.access.ApplicationPolicy;
import dev.mars.annper.release.PolicyCompiler;
import dev.mars.annper.release.PolicyCompiler.Grants;
import dev.mars.annper.release.PolicyCompiler.Reference;
import dev.mars.annper.release.PolicyCompiler.Role;
import dev.mars.annper.release.PolicyCompiler.Screen;
import dev.mars.annper.release.PolicyCompiler.User;
import dev.mars.annper.release.ProviderCatalogue.Binding;
import dev.mars.annper.release.ProviderCatalogue.Source;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.SubjectId;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Function;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Internal JSON reader for a draft's access section. Never publishes a policy or executes draft content. */
public final class PolicyDraft {
    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY, DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .build();

    private PolicyDraft() {}

    public static ApplicationPolicy compile(ApplicationId expected, byte[] bytes) {
        return compile(expected, read(bytes), Field::screen);
    }

    public static ApplicationPolicy compileDefinition(ApplicationCatalogue catalogue, String content) {
        return validate(catalogue, read(content.getBytes(StandardCharsets.UTF_8)));
    }

    public record Compiled(String content, Digest digest, ApplicationPolicy policy) {
        @Override
        public String toString() {
            return "Compiled[application=" + policy.application() + ", digest=" + digest + "]";
        }
    }

    public static Compiled compileBundle(ApplicationCatalogue catalogue, String source) {
        var root = read(source.getBytes(StandardCharsets.UTF_8));
        var policy = validate(catalogue, root);
        String content = JSON.writeValueAsString(normalize(root.value, ""));
        return new Compiled(content, Digest.of(content), policy);
    }

    // Only these collections have set semantics. Preserve screen order and never sort future positional data.
    private static final Set<String> SETS = Set.of("roles", "users", "grants", "overrides", "options");

    private static Object normalize(JsonNode node, String property) {
        if (node.isObject()) {
            var sorted = new TreeMap<String, Object>();
            node.properties().forEach(entry -> sorted.put(entry.getKey(), normalize(entry.getValue(), entry.getKey())));
            return sorted;
        }
        if (node.isArray()) {
            var items = new ArrayList<Object>();
            for (var item : node) items.add(normalize(item, ""));
            if (SETS.contains(property)) items.sort(java.util.Comparator.comparing(JSON::writeValueAsString));
            return items;
        }
        return node;
    }

    private static ApplicationPolicy validate(ApplicationCatalogue catalogue, Field root) {
        boolean modern = root.value.has("layout") || root.value.has("schemaVersion");
        if (modern) {
            root.object("catalogue", "schemaVersion", "layout", "compilerVersion", "providerVersion", "policyVersion",
                    "connection", "datasets", "policy");
            root.child("schemaVersion").requireVersion(HubSchema.VERSION);
            HubSchema.compile(catalogue, root.child("layout").value);
        } else {
            root.object("catalogue", "compilerVersion", "providerVersion", "policyVersion", "connection", "datasets", "policy");
        }
        root.child("catalogue").requireVersion(catalogue.version());
        root.child("compilerVersion").requireVersion(modern ? HubSchema.VERSION : "1.0.0");
        for (String name : List.of("providerVersion", "policyVersion")) {
            root.child(name).requireVersion("1.0.0");
        }
        var provider = catalogue.provider();
        var datasets = root.child("datasets");
        datasets.object(provider.datasets().keySet().toArray(String[]::new));
        var bindings = new HashMap<String, Binding>();
        for (String id : provider.datasets().keySet().stream().sorted().toList()) {
            bindings.put(id, datasets.child(id).binding());
        }
        var policy = root.child("policy");
        if (modern && policy.child("screens").value.size() != catalogue.screens().size()) {
            throw new IllegalArgumentException("/policy/screens: missing screen");
        }
        provider.validate(policy.child("application").application(), root.child("connection").text(), bindings);
        return compile(provider.application(), policy, field -> {
            var screen = field.screen();
            var allowed = catalogue.screens().get(screen.id());
            if (allowed == null) throw field.child("id").invalid("unknown screen");
            if (!allowed.containsAll(screen.options().keySet())) throw field.child("options").invalid("unknown option");
            return screen;
        });
    }

    private static Field read(byte[] bytes) {
        JsonNode tree;
        try {
            tree = JSON.readTree(bytes);
        } catch (JacksonException malformed) {
            // Parser exceptions may include private values, field names or source fragments.
            throw new IllegalArgumentException("/: malformed or duplicate JSON");
        }
        return new Field(tree, "");
    }

    private static ApplicationPolicy compile(ApplicationId expected, Field root, Function<Field, Screen> screen) {
        root.object("schemaVersion", "application", "screens", "roles", "users");
        if (!"1.0.0".equals(root.child("schemaVersion").text())) {
            throw new IllegalArgumentException("/schemaVersion: unsupported policy schema");
        }
        if (!expected.equals(root.child("application").application())) {
            throw new IllegalArgumentException("/application: foreign application");
        }
        return PolicyCompiler.compile(expected, root.child("screens").list(screen),
                root.child("roles").list(Field::role), root.child("users").list(Field::user));
    }

    private record Field(JsonNode value, String path) {
        private Field child(String name) {
            return new Field(value.path(name), path + "/" + name);
        }

        private IllegalArgumentException invalid(String reason) {
            return new IllegalArgumentException((path.isEmpty() ? "/" : path) + ": " + reason);
        }

        private void object(String... allowed) {
            if (value == null || !value.isObject()) throw invalid("expected object");
            if (!Set.of(allowed).containsAll(value.propertyNames())) throw invalid("unknown property");
        }

        private String text() {
            if (!value.isString() || value.asString().isBlank()) throw invalid("expected nonempty string");
            return value.asString();
        }

        private void requireVersion(String expected) {
            if (!expected.equals(text())) throw invalid("unsupported version");
        }

        private Binding binding() {
            object("view", "procedure", "target", "key", "version");
            boolean view = value.has("view");
            if (view == value.has("procedure")) throw invalid("expected one view or procedure");
            var target = child("target");
            return new Binding(view ? Source.VIEW : Source.PROCEDURE, child(view ? "view" : "procedure").text(),
                    target.value.isNull() ? null : target.text(), child("key").text(), child("version").text());
        }

        private boolean flag() {
            if (!value.isBoolean()) throw invalid("expected boolean");
            return value.asBoolean();
        }

        private <T> List<T> list(Function<Field, T> read) {
            if (!value.isArray()) throw invalid("expected array");
            var result = new ArrayList<T>();
            for (int i = 0; i < value.size(); i++) result.add(read.apply(new Field(value.get(i), path + "/" + i)));
            return result;
        }

        private ApplicationId application() {
            try {
                return new ApplicationId(text());
            } catch (IllegalArgumentException failure) {
                throw invalid("invalid application");
            }
        }

        private Reference reference() {
            object("application", "id");
            return new Reference(child("application").application(), child("id").text());
        }

        private Screen screen() {
            object("id", "options");
            var options = child("options");
            if (!options.value.isObject()) throw options.invalid("expected object");
            var enabled = new HashMap<String, Boolean>();
            for (var entry : options.value.properties()) {
                if (!entry.getValue().isBoolean()) throw options.invalid("expected boolean flags");
                enabled.put(entry.getKey(), entry.getValue().asBoolean());
            }
            return new Screen(child("id").text(), enabled);
        }

        private Grants grants() {
            object("screen", "options");
            return new Grants(child("screen").reference(), child("options").list(Field::text));
        }

        private Role role() {
            object("id", "active", "grants");
            return new Role(child("id").text(), child("active").flag(), child("grants").list(Field::grants));
        }

        private User user() {
            object("subject", "active", "preferred", "roles", "overrides");
            var subject = child("subject");
            String id = subject.text();
            if (id.length() > 255) throw subject.invalid("invalid subject");
            return new User(new SubjectId(id), child("active").flag(), child("preferred").flag(),
                    child("roles").list(Field::reference), child("overrides").list(Field::grants));
        }
    }
}
