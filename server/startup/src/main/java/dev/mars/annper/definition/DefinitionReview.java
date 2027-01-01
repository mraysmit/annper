package dev.mars.annper.definition;

import dev.mars.annper.authoring.StudioStore;
import dev.mars.annper.authoring.StudioStore.Draft;
import java.util.HashSet;
import java.util.Set;
import tools.jackson.databind.JsonNode;

/** The host and worker use the same approval rules and trusted, deployment-specific catalogue. */
public final class DefinitionReview {
    private DefinitionReview() {}

    /** Authoring permissions apply to the sections the author actually edited. */
    public static Set<String> edits(JsonNode old, JsonNode next) {
        var result = new HashSet<String>();
        if (!old.path("layout").equals(next.path("layout"))
                || !old.path("policy").path("screens").equals(next.path("policy").path("screens"))) result.add("LAYOUT");
        if (!old.path("connection").equals(next.path("connection"))
                || !old.path("datasets").equals(next.path("datasets"))) result.add("CONNECTION");
        if (!old.path("policy").path("roles").equals(next.path("policy").path("roles"))
                || !old.path("policy").path("users").equals(next.path("policy").path("users"))) result.add("SECURITY");
        return result;
    }

    /** Compare with live rights, including screen switches, active roles and per-user overrides. */
    public static Set<String> required(ApplicationCatalogue catalogue, String published, PolicyDraft.Compiled candidate) {
        if (published == null) return StudioStore.ALL_AREAS;
        var areas = edits(HubSchema.JSON.readTree(published), HubSchema.JSON.readTree(candidate.content()));
        var active = PolicyDraft.compileDefinition(catalogue, published);
        if (!active.members().equals(candidate.policy().members())) areas.add("SECURITY");
        return Set.copyOf(areas);
    }

    /** Revalidate even a draft saved or scheduled by a previous build. */
    public static void verify(ApplicationCatalogue catalogue, Draft draft, String published) {
        var candidate = PolicyDraft.compileBundle(catalogue, draft.content());
        if (!candidate.digest().value().equals(draft.digest()) || !candidate.content().equals(draft.content())
                || !HubSchema.JSON.readTree(candidate.content()).has("layout")
                || !draft.areas().containsAll(required(catalogue, published, candidate))) {
            throw new SecurityException();
        }
    }
}
