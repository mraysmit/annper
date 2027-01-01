package dev.mars.annper.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import dev.mars.annper.authoring.StudioStore.Draft;
import dev.mars.annper.definition.ApplicationCatalogue;
import dev.mars.annper.definition.DefinitionReview;
import dev.mars.annper.definition.HubSchema;
import dev.mars.annper.definition.OperationsHub;
import dev.mars.annper.definition.PolicyDraft;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.node.ObjectNode;

class DefinitionReviewTest {
    private final ApplicationCatalogue base = OperationsHub.catalogue(false, false);

    @Test
    void captionOnlyNeedsLayoutButReenablingGrantedSaveNeedsSecurityToo() {
        var source = withUser("editor", null);
        ((ObjectNode) source.at("/policy/screens/0/options")).put("Save", false);
        var published = PolicyDraft.compileBundle(base, source.toString());
        ((ObjectNode) source.at("/layout/screens/0")).put("title", "Open orders");
        var caption = PolicyDraft.compileBundle(base, source.toString());
        assertEquals(Set.of("LAYOUT"), DefinitionReview.required(base, published.content(), caption));

        ((ObjectNode) source.at("/policy/screens/0/options")).put("Save", true);
        var candidate = PolicyDraft.compileBundle(base, source.toString());
        assertEquals(Set.of("LAYOUT"), DefinitionReview.edits(HubSchema.JSON.readTree(caption.content()),
                HubSchema.JSON.readTree(candidate.content())));
        var areas = Set.of("LAYOUT", "SECURITY");
        assertEquals(areas, DefinitionReview.required(base, published.content(), candidate));
        assertEquals(areas, DefinitionReview.required(base, candidate.content(), published));
        assertThrows(SecurityException.class,
                () -> DefinitionReview.verify(base, draft(candidate, Set.of("LAYOUT")), published.content()));
        DefinitionReview.verify(base, draft(candidate, areas), published.content());
    }

    @Test
    void userOverrideReplacesRoleGrantsWhenAssessingTheChange() {
        var denied = withUser("editor", "Refresh");
        var assigned = withUser("editor", "Delete");
        for (var source : List.of(denied, assigned)) {
            var published = PolicyDraft.compileBundle(base, source.toString());
            ((ObjectNode) source.at("/policy/screens/0/options")).put("Delete", false);
            var candidate = PolicyDraft.compileBundle(base, source.toString());
            assertEquals(source == denied ? Set.of("LAYOUT") : Set.of("LAYOUT", "SECURITY"),
                    DefinitionReview.required(base, published.content(), candidate));
        }
    }

    @Test
    void studioReportsEffectiveMembershipImpactIncludingScreenChangesAndInactiveUsers() {
        var source = withUser("editor", null);
        String before = source.toString();
        assertEquals(new StudioResource.Impact(1, 0, 0), StudioResource.Impact.compare(base, null, before));
        assertEquals(new StudioResource.Impact(0, 0, 0), StudioResource.Impact.compare(base, before, before));
        ((ObjectNode) source.at("/policy/screens/0/options")).put("Save", false);
        assertEquals(new StudioResource.Impact(0, 0, 1), StudioResource.Impact.compare(base, before, source.toString()));
        ((ObjectNode) source.at("/policy/users/0")).put("active", false);
        assertEquals(new StudioResource.Impact(0, 1, 0), StudioResource.Impact.compare(base, before, source.toString()));
    }

    @Test
    void revalidationUsesTheConfiguredCatalogueAndExactCandidate() {
        var inventory = OperationsHub.catalogue(true, false);
        var extended = OperationsHub.catalogue(false, true);
        assertEquals("ops-b3.1/1.1.0", base.compilerIdentity());
        assertEquals("ops-inventory.1/1.1.0", inventory.compilerIdentity());
        assertEquals("ops-extended.1/1.1.0", extended.compilerIdentity());
        for (var catalogue : List.of(base, inventory, extended)) {
            var metadata = HubSchema.template(catalogue);
            var candidate = PolicyDraft.compileBundle(catalogue, metadata.toString());
            var areas = Set.of("LAYOUT", "SECURITY", "CONNECTION");
            DefinitionReview.verify(catalogue, draft(candidate, areas), null);
            var mismatched = catalogue == base ? inventory : base;
            assertThrows(IllegalArgumentException.class,
                    () -> DefinitionReview.verify(mismatched, draft(candidate, areas), null));
            var stale = new Draft("1", "old", candidate.content(), Set.of("author"), areas, List.of());
            assertThrows(SecurityException.class, () -> DefinitionReview.verify(catalogue, stale, null));
        }
    }

    private static Draft draft(PolicyDraft.Compiled candidate, Set<String> areas) {
        return new Draft("1", candidate.digest().value(), candidate.content(), Set.of("author"), areas, List.of());
    }

    private ObjectNode withUser(String role, String override) {
        var source = HubSchema.template(base);
        var user = ((ObjectNode) source.path("policy")).putArray("users").addObject()
                .put("subject", "operator").put("active", true).put("preferred", true);
        user.putArray("roles").addObject().put("application", "ops").put("id", role);
        var overrides = user.putArray("overrides");
        if (override != null) {
            var grant = overrides.addObject();
            grant.putObject("screen").put("application", "ops").put("id", "orders");
            grant.putArray("options").add(override);
        }
        return source;
    }
}
