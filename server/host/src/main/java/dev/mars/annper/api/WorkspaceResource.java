package dev.mars.annper.api;

import dev.mars.annper.definition.ApplicationCatalogue;
import dev.mars.annper.definition.HubSchema;
import dev.mars.annper.preferences.WorkspaceStore;
import dev.mars.annper.preferences.WorkspaceStore.Scope;
import dev.mars.annper.values.Digest;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import java.time.LocalDate;
import java.util.ConcurrentModificationException;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.media.Schema;
import org.eclipse.microprofile.openapi.annotations.parameters.Parameter;

/** The route fixes application, navigation item and screen. Identity comes from the session. */
@Path("/api/v1")
@Produces(MediaType.APPLICATION_JSON)
public class WorkspaceResource {
    static final String ORDERS = "preferences/filters/ops.daily.orders";
    @Inject WorkspaceStore store;
    @Inject PublishedAccess access;
    @Inject ApplicationCatalogue catalogue;
    @Inject MutationGuard guard;
    @Inject io.vertx.ext.web.RoutingContext context;

    @Schema(additionalProperties = Schema.False.class)
    public record OrderCriteria(@Schema(nullable = true) String status,
                                @Schema(nullable = true, maxLength = 128) String search,
                                @Schema(nullable = true) String customer,
                                @Schema(nullable = true) String region,
                                @Schema(nullable = true, format = "date") String from,
                                @Schema(nullable = true, pattern = "^true$") String hideCancelled) {}
    @Schema(requiredProperties = {"revision", "filters", "stale"})
    public record FilterPreference(@Schema(pattern = "^(0|[1-9][0-9]{0,18})$") String revision,
                                   @Schema(nullable = true) OrderCriteria filters, boolean stale) {}
    @Schema(requiredProperties = {"id"})
    public record Acknowledgement(UUID id) {}

    private Scope scope(String digest, boolean write, boolean filters, boolean search) {
        var actor = access.current().orElseThrow(SecurityException::new);
        if (write) guard.check(actor.subject());
        var parameters = context.queryParams();
        var allowed = write && filters ? Set.of("definitionVersion", "revision") : Set.of("definitionVersion");
        if (digest == null || !parameters.names().equals(allowed)
                || allowed.stream().anyMatch(key -> parameters.getAll(key).size() != 1)) {
            throw new IllegalArgumentException();
        }
        if (!actor.digest().equals(new Digest(digest))) throw new ConcurrentModificationException();
        if (!HubSchema.JSON.readTree(actor.content()).has("layout")) throw new SecurityException();
        if (filters) {
            var options = actor.member().options().getOrDefault("orders", Set.of());
            if (!options.contains("Filter") || search && !options.contains("Search")) throw new SecurityException();
            catalogue.business().read(actor.member(), actor.region(), "orders", Set.of("id"), Set.of());
        }
        return new Scope(actor.subject(), catalogue.provider().application(), actor.version(), actor.revision(), actor.digest());
    }

    private static FilterPreference view(WorkspaceStore.Saved saved) {
        return new FilterPreference(Long.toString(saved.revision()), saved.content() == null ? null
                : HubSchema.JSON.readValue(saved.content(), OrderCriteria.class), saved.stale());
    }

    private static long revision(String value) {
        if (value == null || !value.matches("0|[1-9][0-9]{0,18}")) throw new IllegalArgumentException();
        return Long.parseLong(value);
    }

    @GET @Path(ORDERS)
    @Operation(operationId = "readOrderFilters")
    public FilterPreference read(@Parameter(required = true) @QueryParam("definitionVersion") String digest) {
        return view(store.filters(scope(digest, false, true, false)));
    }

    @PUT @Path(ORDERS) @Consumes(MediaType.APPLICATION_JSON)
    @Operation(operationId = "saveOrderFilters")
    public FilterPreference save(@Parameter(required = true) @QueryParam("definitionVersion") String digest,
                                 @Parameter(required = true) @QueryParam("revision") String expected, OrderCriteria values) {
        var actor = scope(digest, true, true, values != null && values.search() != null);
        if (values == null || values.status() != null && !HubSchema.CODES.get("order-status").contains(values.status())
                || values.region() != null && !HubSchema.CODES.get("regions").contains(values.region())
                || values.search() != null && values.search().length() > 128
                || values.hideCancelled() != null && !"true".equals(values.hideCancelled())) {
            throw new IllegalArgumentException();
        }
        if (values.customer() != null) HubSchema.key("customers", values.customer());
        try {
            if (values.from() != null) LocalDate.parse(values.from());
        } catch (java.time.DateTimeException invalid) {
            throw new IllegalArgumentException();
        }
        return view(store.replace(actor, revision(expected), HubSchema.JSON.writeValueAsString(values)));
    }

    @DELETE @Path(ORDERS)
    @Operation(operationId = "resetOrderFilters")
    public FilterPreference reset(@Parameter(required = true) @QueryParam("definitionVersion") String digest,
                                  @Parameter(required = true) @QueryParam("revision") String expected) {
        return view(store.replace(scope(digest, true, true, false), revision(expected), null));
    }

    @GET @Path("messages")
    @Operation(operationId = "workspaceMessages")
    public List<WorkspaceStore.Notice> messages(@Parameter(required = true) @QueryParam("definitionVersion") String digest) {
        return store.inbox(scope(digest, false, false, false));
    }

    @POST @Path("messages/{messageId}/acknowledgement")
    @Operation(operationId = "acknowledgeMessage")
    public Acknowledgement acknowledge(@Parameter(required = true) @QueryParam("definitionVersion") String digest,
                                       @PathParam("messageId") String id) {
        var actor = scope(digest, true, false, false);
        var message = UUID.fromString(id);
        if (!message.toString().equalsIgnoreCase(id)) throw new IllegalArgumentException();
        if (!store.acknowledge(actor, message)) throw new NotFoundException();
        return new Acknowledgement(message);
    }
}
