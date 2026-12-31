package dev.mars.annper.api;

import static org.junit.jupiter.api.Assertions.*;
import dev.mars.annper.definition.ApplicationCatalogue;
import dev.mars.annper.definition.HubSchema;
import dev.mars.annper.definition.OperationsHub;
import dev.mars.annper.definition.PolicyDraft;
import dev.mars.annper.authoring.StudioStore;
import java.util.ConcurrentModificationException;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.node.ObjectNode;

class DraftPreviewTest {
    private final ApplicationCatalogue catalogue = new OperationsHub().catalogue();

    @Test
    void readerPreviewSuppressesWriteOptionsEvenWhenTheDraftGrantsThem() {
        var source = HubSchema.template(catalogue);
        ((tools.jackson.databind.node.ArrayNode)source.at("/policy/roles/1/grants/0/options")).add("Save");
        var compiled = PolicyDraft.compileBundle(catalogue, source.toString());
        var draft = new StudioStore.Draft("1",compiled.digest().value(),compiled.content(),Set.of(),Set.of(),List.of());
        var query = new StudioResource.PreviewRequest("1","1",draft.digest(),"orders","reader");
        var result = DraftPreview.render(catalogue,draft,query);
        assertTrue(result.options().contains("Refresh"));
        assertFalse(result.options().contains("Save"));
    }

    @Test
    void inactiveRoleCannotBorrowAnExistingUsersAssignments() {
        var source = HubSchema.template(catalogue);
        ((ObjectNode)source.at("/policy/roles/1")).put("active",false);
        var user = ((ObjectNode)source.path("policy")).putArray("users").addObject()
                .put("subject","studio-sample").put("active",true).put("preferred",true);
        user.putArray("roles").addObject().put("application","ops").put("id","editor");
        user.putArray("overrides");
        var compiled = PolicyDraft.compileBundle(catalogue, source.toString());
        var draft = new StudioStore.Draft("1",compiled.digest().value(),compiled.content(),Set.of(),Set.of(),List.of());
        var query = new StudioResource.PreviewRequest("1","1",draft.digest(),"customers","reader");
        var reply = DraftPreview.render(catalogue,draft,query);
        assertFalse(reply.active());
        assertTrue(reply.rows().isEmpty() && reply.fields().isEmpty() && reply.options().isEmpty());
        assertThrows(ConcurrentModificationException.class, () -> DraftPreview.render(catalogue,null,query));
        var altered = new StudioStore.Draft("1",draft.digest(),draft.content().replace("Customer records","Changed"),
                Set.of(), Set.of(), List.of());
        assertThrows(SecurityException.class, () -> DraftPreview.render(catalogue,altered,query));
    }
}
