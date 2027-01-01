package dev.mars.annper.definition;

import dev.mars.annper.release.ProviderCatalogue.Source;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** Typed, allow-listed Operations Hub layout. Titles, labels and field order are authored. */
public final class HubSchema {
    public static final JsonMapper JSON = JsonMapper.builder().build();
    static final String VERSION = "1.1.0";
    public static final Set<String> MUTATIONS = dev.mars.annper.access.BusinessPolicy.MUTATIONS;
    public static final Map<String, String> PREFIX = Map.of("orders", "O", "customers", "C", "products", "P", "employees", "E",
            "inventory", "I", "regions", "R", "sales", "S", "associations", "A");
    public static final Map<String, List<String>> CODES = Map.of("regions", List.of("EU", "UK"),
            "segments", List.of("Retail", "Wholesale"), "order-status", List.of("Draft", "Confirmed", "Cancelled"));
    static final Map<String, String> LOOKUPS = Map.of("customers", "name", "employees", "name", "products", "name");
    public record Field(String id, String label, String type, String list, boolean required, boolean generated, int maxLength) {}
    public record Screen(String id, String title, String type, List<Field> fields, List<String> criteria) {}
    public record Layout(List<Screen> screens, Map<String, List<String>> codes, Map<String, String> lookups) {}
    private static Field field(String id, String label, String type, String list, boolean required, int limit) {
        return new Field(id, label, type, list, required, false, limit);
    }
    private static final Field ID = new Field("id", "ID", "key", null, false, true, 0);
    private static final Field REGION = new Field("region", "Region", "code", "regions", true, true, 0);
    private static final Layout MODEL = new Layout(List.of(
            new Screen("orders", "Order register", "grid", List.of(ID,
                    field("customer", "Customer", "lookup", "customers", true, 0), REGION,
                    field("product", "Product", "lookup", "products", true, 0),
                    field("orderDate", "Order date", "date", null, true, 0),
                    field("amount", "Amount", "decimal", null, true, 0),
                    field("status", "Status", "code", "order-status", true, 0),
                    field("owner", "Owner", "text", null, true, 255),
                    new Field("updatedAt", "Updated", "instant", null, false, true, 0)),
                    List.of("status", "search_text", "region", "customer", "from_date", "hide_cancelled")),
            new Screen("customers", "Customer records", "field", List.of(ID,
                    field("name", "Name", "text", null, true, 80),
                    field("segment", "Segment", "code", "segments", true, 0), REGION,
                    field("email", "Email", "email", null, true, 254),
                    field("phone", "Phone", "text", null, false, 64),
                    field("creditLimit", "Credit limit", "decimal", null, true, 0),
                    field("active", "Active", "boolean", null, true, 0),
                    field("accountManager", "Account manager", "lookup", "employees", true, 0),
                    field("notes", "Notes", "text", null, false, 400)), List.of())), CODES, LOOKUPS);

    private static final Screen INVENTORY = new Screen("inventory", "Inventory by product", "masterDetail", List.of(
            new Field("warehouse","Warehouse","text",null,true,true,80),
            new Field("onHand","On hand","integer",null,true,true,0),
            new Field("reserved","Reserved","integer",null,true,true,0),
            field("available","Available","integer",null,true,0),
            new Field("reorderAt","Reorder at","integer",null,true,true,0),
            new Field("status","Status","text",null,true,true,0)), List.of("product"));

    private static Field display(String id, String label, String type) {
        return new Field(id,label,type,null,true,true,0);
    }

    private static final Screen REGIONS = new Screen("regions","Regional hierarchy","treeDetail",List.of(
            display("name","Region","text"), display("id","Node ID","key"), display("type","Type","text"),
            display("owner","Owner","text"), display("status","Status","text"), display("parent","Parent","text"),
            display("childCount","Child nodes","integer")), List.of());
    private static final Screen ASSOCIATIONS = new Screen("associations","Customer products","junction",List.of(
            new Field("customer","Customer","lookup","customers",true,true,0),
            new Field("product","Product","lookup","products",true,true,0),
            field("linked","Assigned","boolean",null,true,0)), List.of("customer"));
    private static final Screen SALES = new Screen("sales","Sales performance","chart",List.of(
            display("month","Month","text"), display("actual","Actual","decimal"),
            display("target","Target","decimal")), List.of("period"));

    private static Layout model(ApplicationCatalogue catalogue) {
        if (!catalogue.screens().containsKey("inventory")) return MODEL;
        var screens = new ArrayList<>(MODEL.screens());
        screens.add(INVENTORY);
        if (catalogue.screens().containsKey("regions")) screens.addAll(List.of(REGIONS, ASSOCIATIONS, SALES));
        return new Layout(List.copyOf(screens), CODES, LOOKUPS);
    }

    private HubSchema() {}

    public static ObjectNode template(ApplicationCatalogue catalogue) {
        var root = JSON.createObjectNode();
        root.put("catalogue", catalogue.version()).put("schemaVersion", VERSION).put("compilerVersion", VERSION)
                .put("policyVersion", "1.0.0").put("providerVersion", "1.0.0")
                .put("connection", catalogue.provider().connection());
        var layout = model(catalogue);
        root.set("layout", JSON.valueToTree(layout));
        var datasets = root.putObject("datasets");
        catalogue.provider().datasets().forEach((id, binding) -> datasets.putObject(id)
                .put(binding.source() == Source.VIEW ? "view" : "procedure", binding.read())
                .put("target", binding.target()).put("key", binding.key()).put("version", binding.version()));
        var policy = root.putObject("policy").put("schemaVersion", "1.0.0")
                .put("application", catalogue.provider().application().value());
        var screens = policy.putArray("screens");
        var roles = policy.putArray("roles");
        var editor = roles.addObject().put("id", "editor").put("active", true).putArray("grants");
        var reader = roles.addObject().put("id", "reader").put("active", true).putArray("grants");
        for (var screen : layout.screens()) {
            var options = screens.addObject().put("id", screen.id()).putObject("options");
            var names = catalogue.screens().get(screen.id()).stream().sorted().toList();
            names.forEach(name -> options.put(name, true));
            for (var target : List.of(editor, reader)) {
                var grant = target.addObject();
                grant.putObject("screen").put("application", catalogue.provider().application().value()).put("id", screen.id());
                var allowed = grant.putArray("options");
                names.stream().filter(n -> target == editor || !MUTATIONS.contains(n))
                        .forEach(allowed::add);
            }
        }
        policy.putArray("users");
        return root;
    }

    public static Layout compile(JsonNode node) {
        return compile(node, MODEL);
    }

    /** Server-owned DataClass policies. Zero is an explicit always-refresh decision. */
    public record CachePolicy(int seconds, boolean writable) {}

    public static CachePolicy cachePolicy(String dataset) {
        return switch (dataset) {
            case "orders" -> new CachePolicy(30, true);
            case "customers" -> new CachePolicy(60, true);
            case "products", "employees", "regions" -> new CachePolicy(300, false);
            case "sales" -> new CachePolicy(900, false);
            case "inventory", "associations" -> new CachePolicy(0, true);
            default -> throw invalid("/datasets/" + dataset + "/cache");
        };
    }

    public static Layout compile(ApplicationCatalogue catalogue, JsonNode node) {
        // Only the registered writable sources participate in receipt-backed generation changes.
        // ProviderCatalogue.validate verifies projection and receipt capabilities before publication.
        catalogue.provider().datasets().forEach((id, binding) -> {
            if (cachePolicy(id).writable() != (binding.target() != null)) throw invalid("/datasets/" + id + "/cache");
        });
        return compile(node, model(catalogue));
    }

    private static Layout compile(JsonNode node, Layout layout) {
        JsonNode expected = JSON.valueToTree(layout);
        if (!expected.propertyNames().equals(node.propertyNames())) throw invalid("/layout");
        for (String key : List.of("codes", "lookups")) {
            if (!expected.path(key).equals(node.path(key))) throw invalid("/layout/" + key);
        }
        var screens = node.path("screens");
        if (!screens.isArray() || screens.size() != layout.screens().size()) throw invalid("/layout/screens");
        var compiled = new ArrayList<Screen>();
        var seen = new HashSet<String>();
        for (int i = 0; i < screens.size(); i++) {
            var screen = screens.get(i);
            String path = "/layout/screens/" + i;
            String id = text(screen.path("id"), path + "/id");
            if (!seen.add(id)) throw invalid(path + "/id");
            var model = layout.screens.stream().filter(s -> s.id.equals(id)).findFirst().orElseThrow(() -> invalid(path + "/id"));
            JsonNode reference = JSON.valueToTree(model);
            if (!screen.propertyNames().equals(reference.propertyNames()) || !screen.path("type").equals(reference.path("type"))) {
                throw invalid(path);
            }
            if (!screen.path("criteria").equals(reference.path("criteria"))) throw invalid(path + "/criteria");
            var fields = screen.path("fields");
            if (!fields.isArray() || fields.size() != model.fields.size()) throw invalid(path + "/fields");
            var available = new HashMap<String, Field>();
            model.fields.forEach(field -> available.put(field.id, field));
            var ordered = new ArrayList<Field>();
            for (int j = 0; j < fields.size(); j++) {
                var field = fields.get(j);
                String p = path + "/fields/" + j;
                var known = available.remove(text(field.path("id"), p + "/id"));
                if (known == null) throw invalid(p + "/id");
                ObjectNode canonical = JSON.valueToTree(known);
                canonical.put("label", text(field.path("label"), p + "/label"));
                for (String key : canonical.propertyNames()) {
                    if (!canonical.path(key).equals(field.path(key))) throw invalid(p + "/" + key);
                }
                if (!canonical.equals(field)) throw invalid(p);
                ordered.add(JSON.treeToValue(canonical, Field.class));
            }
            compiled.add(new Screen(id, text(screen.path("title"), path + "/title"), model.type, List.copyOf(ordered), model.criteria));
        }
        return new Layout(List.copyOf(compiled), CODES, LOOKUPS);
    }

    public record Link(String customer, long product) {}

    public static Link link(String id) {
        if (id == null || !id.matches("A[1-9][0-9]{0,18}[.][1-9][0-9]{0,18}")) throw invalid("/id");
        int dot = id.indexOf('.');
        return new Link("C" + key("customers", "C" + id.substring(1,dot)),
                key("products", "P" + id.substring(dot+1)));
    }

    public static void checkLinkOption(Set<String> options, Map<String,Object> fields) {
        if (!(fields.get("linked") instanceof Boolean add)) throw invalid("/fields/linked");
        if (!options.contains(add ? "Add" : "Remove")) throw new SecurityException();
    }

    public static long key(String dataset, String value) {
        if (value == null || !value.matches("[OCPEIRSA][1-9][0-9]{0,18}") || !value.startsWith(PREFIX.get(dataset))) {
            throw invalid("/id");
        }
        try { return Long.parseLong(value.substring(1)); }
        catch (NumberFormatException ex) { throw invalid("/id"); }
    }

    public static Map<String, Object> values(String dataset, Map<String, Object> raw, boolean insert) {
        var model = dataset.equals("inventory") ? INVENTORY : dataset.equals("associations") ? ASSOCIATIONS :
                MODEL.screens.stream().filter(s -> s.id.equals(dataset)).findFirst().orElseThrow(SecurityException::new);
        var values = new LinkedHashMap<String, Object>();
        for (var field : model.fields) {
            if (field.generated) continue;
            String name = field.id;
            if (!raw.containsKey(name) && !insert) continue;
            Object input = raw.get(name);
            if (input == null && !field.required) {
                if (raw.containsKey(name)) values.put(name, null);
                continue;
            }
            if (field.type.equals("boolean") && input instanceof Boolean) {
                values.put(name, input);
                continue;
            }
            String path = "/fields/" + name;
            if (!(input instanceof String s) || s.isBlank() || field.maxLength > 0 && s.length() > field.maxLength) {
                throw invalid(path);
            }
            Object value = switch (field.type) {
                case "integer" -> {
                    if (!s.matches("0|[1-9][0-9]{0,18}")) throw invalid(path);
                    try { yield Long.parseLong(s); } catch (NumberFormatException ex) { throw invalid(path); }
                }
                case "text" -> s;
                case "email" -> {
                    if (!s.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) throw invalid(path);
                    yield s;
                }
                case "date" -> {
                    if (!s.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) throw invalid(path);
                    try { yield LocalDate.parse(s); }
                    catch (java.time.DateTimeException ex) { throw invalid(path); }
                }
                case "decimal" -> {
                    if (!s.matches("(0|[1-9][0-9]{0,16})(\\.[0-9]{1,2})?")) throw invalid(path);
                    yield new BigDecimal(s).setScale(2);
                }
                case "lookup" -> key(field.list, s);
                case "code" -> {
                    if (!CODES.get(field.list).contains(s)) throw invalid(path);
                    yield s;
                }
                default -> throw invalid(path);
            };
            values.put(name, value);
        }
        if (values.size() != raw.size()) throw invalid("/fields");
        return values;
    }

    private static String text(JsonNode value, String path) {
        if (!value.isString() || value.asString().isBlank() || value.asString().length() > 80) throw invalid(path);
        return value.asString();
    }

    private static IllegalArgumentException invalid(String path) {
        return new IllegalArgumentException(path + ": incompatible Operations Hub definition or value");
    }
}
