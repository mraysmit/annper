package dev.mars.annper.api;

import dev.mars.annper.definition.ApplicationCatalogue;
import dev.mars.annper.definition.HubSchema;
import dev.mars.annper.definition.PolicyDraft;
import dev.mars.annper.authoring.StudioStore;
import dev.mars.annper.values.SubjectId;
import java.util.ConcurrentModificationException;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.node.ObjectNode;

/** A closed sample projection. No provider, runtime identity or mutation ports. */
final class DraftPreview {
    private DraftPreview() {}

    static StudioResource.PreviewResult render(ApplicationCatalogue catalogue, StudioStore.Draft draft,
                                                StudioResource.PreviewRequest request) {
        if (draft == null || !draft.generation().equals(request.generation())
                || !draft.digest().equals(request.digest())) throw new ConcurrentModificationException();
        if (!("reader".equals(request.role()) || "editor".equals(request.role()))
                || request.screen() == null || !catalogue.screens().containsKey(request.screen())) {
            throw new IllegalArgumentException();
        }
        var compiled = PolicyDraft.compileBundle(catalogue, draft.content());
        if (!compiled.digest().value().equals(draft.digest())) throw new SecurityException();
        var root = HubSchema.JSON.readTree(compiled.content());
        var layout = HubSchema.compile(catalogue, root.path("layout"));
        var screen = layout.screens().stream().filter(s -> s.id().equals(request.screen())).findFirst().orElseThrow();
        var policy = (ObjectNode) root.path("policy");
        // Discard every real assignment and override before resolving the representative role.
        var sample = new SubjectId("studio-sample");
        var user = policy.putArray("users").addObject().put("subject", sample.value())
                .put("active", true).put("preferred", false);
        user.putArray("overrides");
        user.putArray("roles").addObject().put("application", catalogue.provider().application().value())
                .put("id", request.role());
        var member = PolicyDraft.compileDefinition(catalogue, root.toString()).members().get(sample);
        if (!catalogue.business().canRead(member, "EU", screen.id())) {
            return new StudioResource.PreviewResult(request, false, List.of(), List.of(), List.of());
        }
        var rule = catalogue.business().datasets().get(screen.id());
        var names = new HashSet<>(rule.visible());
        if (member.activeRoles().contains("editor")) names.addAll(rule.editorOnly());
        var scope = catalogue.business().read(member, "EU", screen.id(), names, Set.of());
        var fields = screen.fields().stream().filter(f -> names.contains(f.id())).toList();
        var options = member.options().getOrDefault(screen.id(), Set.of()).stream()
                .filter(option -> member.activeRoles().contains("editor") || !HubSchema.MUTATIONS.contains(option))
                .sorted().toList();
        var rows = samples(screen.id()).stream().map(scope::project).toList();
        return new StudioResource.PreviewResult(request, true, fields, options, rows);
    }

    private static List<Map<String,Object>> samples(String screen) {
        if (screen.equals("regions")) return List.of(Map.of("id","R1","version","1","region","EU",
                "parentId","","name","Sample region","type","Region","owner","Sample owner",
                "status","Active","parent","—","childCount","0"));
        if (screen.equals("sales")) return List.of(Map.of("id","S1","version","1","region","EU",
                "month","2026-01","actual","250.00","target","300.00"));
        if (screen.equals("associations")) return List.of(Map.of("id","A1.1","version","1","region","EU",
                "customer","Sample customer","product","Sample product","linked",true));
        if (screen.equals("inventory")) return List.of(Map.of("id","I1","version","1","region","EU",
                "product","P1","warehouse","Sample warehouse","reserved","4","onHand","24","available","20",
                "reorderAt","25","status","Reorder"));
        if (screen.equals("orders")) return List.of(order("O1", "Draft", "125.00"), order("O2", "Confirmed", "48.50"));
        return List.of(Map.ofEntries(Map.entry("id","C1"), Map.entry("version","1"), Map.entry("region","EU"),
                Map.entry("name","Sample customer"), Map.entry("segment","Retail"), Map.entry("active",true),
                Map.entry("email","sample@example.invalid"), Map.entry("phone","0000"), Map.entry("creditLimit","500.00"),
                Map.entry("accountManager","Sample manager"), Map.entry("notes","Preview only")));
    }

    private static Map<String,Object> order(String id, String status, String amount) {
        return Map.of("id",id, "version","1", "customer","Sample customer", "region","EU",
                "product","Sample product", "orderDate","2026-10-01", "amount",amount, "status",status,
                "owner","Sample editor", "updatedAt","2026-10-01T09:00:00Z");
    }
}
