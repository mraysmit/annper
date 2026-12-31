package dev.mars.annper.api;

import static org.junit.jupiter.api.Assertions.*;
import dev.mars.annper.definition.HubSchema;
import dev.mars.annper.definition.OperationsHub;
import dev.mars.annper.definition.PolicyDraft;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.node.ObjectNode;

class HubSchemaTest {
    @Test
    void linkChangesRequireTheMatchingGrantAndCanonicalPair() {
        assertEquals(new HubSchema.Link("C41", 1), HubSchema.link("A41.1"));
        for (var invalid : java.util.List.of("A41","A41.0","A041.1","A41.1.2","C41.1","A41.9223372036854775808")) {
            assertThrows(IllegalArgumentException.class, () -> HubSchema.link(invalid));
        }
        for (boolean value : new boolean[]{true,false}) {
            var options = java.util.Set.of("Save", value ? "Add" : "Remove");
            HubSchema.checkLinkOption(options, Map.of("linked",value));
            assertThrows(SecurityException.class, () -> HubSchema.checkLinkOption(options,Map.of("linked",!value)));
            assertThrows(IllegalArgumentException.class, () -> HubSchema.checkLinkOption(options,Map.of("linked","true")));
        }
    }

    private void reject(java.util.function.Consumer<ObjectNode> edit) {
        var layout = (ObjectNode) HubSchema.template(new OperationsHub().catalogue()).path("layout");
        edit.accept(layout);
        assertThrows(IllegalArgumentException.class, () -> HubSchema.compile(layout));
    }

    @Test
    void checksLayoutShapeAndEveryReferencedFieldBeforePublication() {
        reject(layout -> layout.remove("codes"));
        reject(layout -> layout.putObject("lookups"));
        reject(layout -> layout.put("screens",false));
        reject(layout -> layout.putArray("screens"));
        reject(layout -> ((ObjectNode)layout.at("/screens/1")).put("id","orders"));
        for (String property : new String[]{"type","extra","fields"}) {
            reject(layout -> ((ObjectNode)layout.at("/screens/0")).put(property,"invalid"));
        }
        reject(layout -> ((ObjectNode)layout.at("/screens/0")).putArray("fields"));
        reject(layout -> ((ObjectNode)layout.at("/screens/0/fields/1")).put("id","unregistered"));
        reject(layout -> ((ObjectNode)layout.at("/screens/0/fields/1")).put("extra",true));
        reject(layout -> ((ObjectNode)layout.at("/screens/0")).put("title",false));
        for (String title : new String[]{"  ","a".repeat(81)}) {
            reject(layout -> ((ObjectNode)layout.at("/screens/0")).put("title",title));
        }
    }

    @Test
    void stockCountsAreExactAndOnlyAvailableIsWritable() {
        assertEquals(71L, HubSchema.key("inventory","I71"));
        assertThrows(IllegalArgumentException.class, () -> HubSchema.key("inventory","P71"));
        assertEquals(Map.of("available", 9007199254740993L),
                HubSchema.values("inventory", Map.of("available","9007199254740993"),false));
        assertEquals(Map.of("available", 0L), HubSchema.values("inventory",Map.of("available","0"),false));
        for (Object invalid : java.util.List.of(1, true, "-1", "01", "1.0", " 2", "1e3", "9223372036854775808")) {
            assertThrows(IllegalArgumentException.class,
                    () -> HubSchema.values("inventory",Map.of("available",invalid),false));
        }
        for (String name : java.util.List.of("product","id","onHand","reserved","warehouse","status","reorderAt")) {
            assertThrows(IllegalArgumentException.class,
                    () -> HubSchema.values("inventory",Map.of(name,"4","available","2"),false));
        }
    }

    @Test
    void distinguishesOmittedOptionalFieldsFromNullAndRejectsInvalidWireTypes() {
        var clear = HubSchema.values("customers",java.util.Collections.singletonMap("phone",null),false);
        assertTrue(clear.containsKey("phone"));
        assertNull(clear.get("phone"));
        assertFalse(clear.containsKey("notes"));
        for (var input : java.util.List.of(Map.<String,Object>of("email","no-domain"),
                Map.<String,Object>of("active","true"),Map.<String,Object>of("name"," "),
                Map.<String,Object>of("notes","n".repeat(401)),Map.<String,Object>of("segment","Corporate"))) {
            assertThrows(IllegalArgumentException.class, () -> HubSchema.values("customers",input,false));
        }
        for (String date : new String[]{"2026-02-29","2025/01/01"}) {
            assertThrows(IllegalArgumentException.class, () -> HubSchema.values("orders",Map.of("orderDate",date),false));
        }
        assertThrows(IllegalArgumentException.class, () -> HubSchema.key("orders",null));
    }

    @Test
    void preservesPresentationButRejectsSubstitutedReferences() {
        var catalogue = new OperationsHub().catalogue();
        var root = HubSchema.template(catalogue);
        var original = PolicyDraft.compileBundle(catalogue, root.toString());
        assertEquals(original, PolicyDraft.compileBundle(catalogue, original.content()));
        var first = (ObjectNode) root.at("/layout/screens/0");
        first.put("title", "Receiving");
        assertNotEquals(original.digest(), PolicyDraft.compileBundle(catalogue, root.toString()).digest());
        var field = (ObjectNode) root.at("/layout/screens/0/fields/1");
        field.put("list", "employees");
        assertTrue(assertThrows(IllegalArgumentException.class, () -> PolicyDraft.compileBundle(catalogue, root.toString()))
                .getMessage().startsWith("/layout/screens/0/fields/1/list"));
        field.put("list", "customers").put("type", "sql");
        assertThrows(IllegalArgumentException.class, () -> PolicyDraft.compileBundle(catalogue, root.toString()));
        first.putArray("criteria").add("raw");
        assertThrows(IllegalArgumentException.class, () -> PolicyDraft.compileBundle(catalogue, root.toString()));
    }

    @Test
    void acceptsExactWireValuesAndBlocksForgedManagedFields() {
        assertEquals("99999999999999999.99", HubSchema.values("orders",
                Map.of("amount","99999999999999999.99"),false).get("amount").toString());
        for (String value : new String[]{"-1", "1e4", "0.001", "100000000000000000.00"}) {
            assertThrows(IllegalArgumentException.class, () -> HubSchema.values("orders", Map.of("amount",value), false));
        }
        for (String value : new String[]{"P41","C041","C0","C9223372036854775808"}) {
            assertThrows(IllegalArgumentException.class, () -> HubSchema.key("customers", value));
        }
        assertThrows(IllegalArgumentException.class, () -> HubSchema.values("customers", Map.of("region","UK"), false));
        assertThrows(IllegalArgumentException.class, () -> HubSchema.values("orders", Map.of("amount", 1.01), false));
        assertThrows(IllegalArgumentException.class, () -> HubSchema.values("orders", Map.of("amount","1"), true));
    }
}
