package dev.mars.annper.architecture;

import static java.util.Map.entry;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import java.util.spi.ToolProvider;
import java.util.stream.Stream;

/**
 * The server dependency rules in docs/IMPLEMENTATION_PLAN.md, sections 1 and 2. Change the plan and this class together.
 *
 * <p>Maven controls the classpath. These rules also cover packages in the same jar.
 */
final class ModuleRules {

    /** The Maven module owning a package, its allowed annper dependencies and its library rules. */
    record Rule(String directory, Set<String> uses, Predicate<String> allowsLibrary) {}

    private static final String ANNPER = "dev.mars.annper.";

    /** Core decides and computes. It has no files, network, SQL or frameworks. */
    private static final Set<String> CORE_PACKAGES = Set.of(
            "java.lang", "java.lang.annotation", "java.lang.constant", "java.lang.invoke", "java.lang.runtime",
            "java.math", "java.nio.charset", "java.security", "java.text",
            "java.time", "java.time.chrono", "java.time.format", "java.time.temporal", "java.time.zone",
            "java.util", "java.util.concurrent", "java.util.concurrent.atomic", "java.util.concurrent.locks",
            "java.util.function", "java.util.regex", "java.util.stream");

    private static final Set<String> CORE = Set.of(
            "values", "audit", "access", "release", "authoring", "workspace", "query", "changes", "preferences", "jobs");
    private static final Set<String> ADAPTERS = Set.of("adapter.store.postgres", "adapter.provider.postgres");
    private static final String[] WEB = {"jakarta.ws.rs", "jakarta.servlet", "io.vertx", "org.jboss.resteasy"};
    private static final String[] DATABASE = {"java.sql", "javax.sql", "org.postgresql", "io.agroal", "org.flywaydb"};

    /** Rules by package name below {@code dev.mars.annper}. */
    static final Map<String, Rule> RULES = Map.ofEntries(
            core("values"),
            core("audit", "values"),
            core("access", "values", "audit"),
            core("release", "values", "audit", "access"),
            core("authoring", "values", "audit", "access", "release"),
            core("workspace", "values", "access", "release"),
            core("query", "values", "access", "release"),
            core("changes", "values", "audit", "access", "release"),
            core("preferences", "values", "access", "release"),
            core("jobs", "values", "audit", "access", "release", "query", "changes"),
            entry("adapter.store.postgres", new Rule("adapters",
                    Set.of("values", "audit", "access", "release", "authoring", "changes", "preferences", "jobs"),
                    anythingExcept(WEB))),
            entry("adapter.provider.postgres", new Rule("adapters",
                    Set.of("values", "query", "changes"), anythingExcept(WEB))),
            entry("definition", new Rule("startup", Set.of("values", "access", "release", "authoring"),
                    anythingExcept(both(WEB, DATABASE)))),
            entry("api", new Rule("host", union(CORE, Set.of("definition")), anythingExcept(DATABASE))),
            // Knows no database product, so that every engine passes the same tests.
            entry("adapter.store.conformance", new Rule("adapters",
                    Set.of("values", "access", "release", "changes", "jobs"), anythingExcept(both(WEB, DATABASE)))),
            // These three may create data sources but leave SQL to the adapters.
            entry("startup", new Rule("startup", union(CORE, ADAPTERS), anythingExcept(both(WEB, "java.sql")))),
            entry("host", new Rule("host", union(CORE, ADAPTERS, Set.of("api", "startup")), anythingExcept("java.sql"))),
            entry("worker", new Rule("worker", union(CORE, ADAPTERS, Set.of("startup", "definition")),
                    anythingExcept(both(WEB, "java.sql")))));

    private static final Pattern CLASS_USES_CLASS = Pattern.compile("^\\s+(\\S+)\\s+->\\s+(\\S+)", Pattern.MULTILINE);

    private ModuleRules() {}

    /** Reads which classes each compiled class uses, with the JDK's own {@code jdeps}. */
    static Map<String, Set<String>> classesUsedIn(Collection<Path> classDirectories) {
        var arguments = new ArrayList<>(List.of("-verbose:class", "-filter:none"));
        classDirectories.forEach(directory -> arguments.add(directory.toString()));
        var output = new StringWriter();
        int exit = ToolProvider.findFirst("jdeps").orElseThrow()
                .run(new PrintWriter(output), new PrintWriter(output), arguments.toArray(String[]::new));
        if (exit != 0) throw new IllegalStateException("jdeps failed: " + output);

        var uses = new TreeMap<String, Set<String>>();
        CLASS_USES_CLASS.matcher(output.toString()).results()
                .forEach(line -> uses.computeIfAbsent(line.group(1), _ -> new TreeSet<>()).add(line.group(2)));
        return uses;
    }

    /** Describes every use that the rules do not allow. An empty list means the classes follow the rules. */
    static List<String> violations(Map<String, Set<String>> uses) {
        var found = new ArrayList<String>();
        uses.forEach((user, usedClasses) -> {
            var module = moduleOf(user);
            if (module == null) {
                found.add(user + " is not in a known module");
                return;
            }
            var rule = RULES.get(module);
            for (var used : usedClasses) {
                boolean allowed = used.startsWith(ANNPER)
                        ? module.equals(moduleOf(used)) || rule.uses().contains(String.valueOf(moduleOf(used)))
                        : rule.allowsLibrary().test(packageOf(used));
                if (!allowed) found.add(module + " must not use " + used + " (in " + user + ")");
            }
        });
        return found;
    }

    /** The name in {@link #RULES} of the module that owns a class, or null if there is none. */
    static String moduleOf(String className) {
        return RULES.keySet().stream()
                .filter(module -> within(packageOf(className), ANNPER + module))
                .findFirst().orElse(null);
    }

    private static Map.Entry<String, Rule> core(String name, String... uses) {
        return entry(name, new Rule("core", Set.of(uses), CORE_PACKAGES::contains));
    }

    private static Predicate<String> anythingExcept(String... packages) {
        return name -> List.of(packages).stream().noneMatch(banned -> within(name, banned));
    }

    private static boolean within(String name, String parent) {
        return name.equals(parent) || name.startsWith(parent + ".");
    }

    private static String packageOf(String className) {
        return className.substring(0, Math.max(0, className.lastIndexOf('.')));
    }

    private static String[] both(String[] first, String... second) {
        return Stream.concat(Stream.of(first), Stream.of(second)).toArray(String[]::new);
    }

    @SafeVarargs
    private static Set<String> union(Set<String>... sets) {
        var all = new TreeSet<String>();
        for (var set : sets) all.addAll(set);
        return all;
    }
}
