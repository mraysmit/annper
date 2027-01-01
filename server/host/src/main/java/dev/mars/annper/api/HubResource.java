package dev.mars.annper.api;

import dev.mars.annper.definition.ApplicationCatalogue;
import dev.mars.annper.definition.HubSchema;
import dev.mars.annper.changes.BusinessProvider;
import dev.mars.annper.changes.ChangeSet;
import dev.mars.annper.changes.HubTargets;
import dev.mars.annper.changes.OperationStore;
import dev.mars.annper.changes.Outcome;
import dev.mars.annper.changes.Reservation;
import dev.mars.annper.changes.Submission;
import dev.mars.annper.query.HubQueries;
import dev.mars.annper.values.Digest;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.ConcurrentModificationException;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.headers.Header;
import org.eclipse.microprofile.openapi.annotations.media.Content;
import org.eclipse.microprofile.openapi.annotations.media.Schema;
import org.eclipse.microprofile.openapi.annotations.responses.APIResponse;

@Path("/api/v1/hub")
@Produces(MediaType.APPLICATION_JSON)
public class HubResource {
    private static final org.jboss.logging.Logger LOG = org.jboss.logging.Logger.getLogger(HubResource.class);
    @Inject PublishedAccess access;
    @Inject ApplicationCatalogue catalogue;
    @Inject HubQueries queries;
    @Inject HubReadCache cache;
    @Inject HubTargets targets;
    @Inject OperationStore operations;
    @Inject MutationGuard guard;
    @Inject io.vertx.ext.web.RoutingContext context;

    public record Page(List<Map<String, Object>> rows, String next) {}
    public record Change(String action, String id, String version, Map<String, Object> fields) {}
    public record Batch(String definitionVersion, String key, List<Change> changes, String product) {}
    public record SavedRow(String id, String version) {}
    public record Result(String operation, String outcome, List<SavedRow> rows) {}
    public record SaveStatus(String operation, String dataset, String acceptedAt, String outcome, String delivery) {}

    /** Status survives withdrawal. Never expose a row, request key, payload or definition here. */
    @GET
    @Path("operations")
    @Operation(operationId = "hubOperations", summary = "Read up to 20 of your saves, or check one by ID or dataset and original key")
    public List<SaveStatus> operations(@QueryParam("id") String id, @QueryParam("dataset") String dataset,
                                       @HeaderParam("X-Annper-Request-Key") String key) {
        var subject = access.subject();
        var application = catalogue.provider().application();
        var parameters = context.queryParams();
        for (String name : parameters.names()) {
            if (!Set.of("id", "dataset").contains(name) || parameters.getAll(name).size() != 1) {
                throw new IllegalArgumentException();
            }
        }
        if ((key == null) != (dataset == null) || id != null && key != null
                || dataset != null && !Set.of("orders", "customers", "inventory", "associations").contains(dataset)) {
            throw new IllegalArgumentException();
        }
        var matches = id != null ? operations.find(UUID.fromString(id)).stream()
                : key != null ? operations.find(subject, application, dataset, UUID.fromString(key)).stream()
                : operations.recent(subject, application).stream();
        return matches.filter(op -> op.submission().by().subject().equals(subject)
                        && op.submission().application().equals(application)
                        && Set.of("orders", "customers", "inventory", "associations").contains(op.submission().scope()))
                .map(this::status).toList();
    }

    private SaveStatus status(dev.mars.annper.changes.Operation operation) {
        var scope = operation.submission().scope();
        var outcome = operation.outcome();
        if (outcome == Outcome.IN_PROGRESS || outcome == Outcome.UNKNOWN || outcome == Outcome.COMMITTED) {
            // Reconcile only from the transaction-linked proof. Missing evidence never authorizes replay.
            if (targets.target(scope).receipt(operation).isPresent()) {
                if (outcome != Outcome.COMMITTED) operations.settle(operation.id(), Outcome.COMMITTED);
                outcome = Outcome.COMMITTED;
            } else if (outcome == Outcome.COMMITTED) {
                outcome = Outcome.UNKNOWN;
            }
        }
        return new SaveStatus(operation.id().toString(), scope, operation.acceptedAt().toString(), outcome.name(),
                operations.delivery(operation.id()).name());
    }

    private PublishedAccess.Access current(String version) {
        if (version == null) throw new IllegalArgumentException();
        var actor = access.current().orElseThrow(SecurityException::new);
        if (!actor.digest().equals(new Digest(version))) throw new ConcurrentModificationException();
        if (!HubSchema.JSON.readTree(actor.content()).has("layout")) throw new SecurityException();
        return actor;
    }

    private Set<String> fields(PublishedAccess.Access actor, String dataset) {
        var rule = catalogue.business().datasets().get(dataset);
        if (rule == null) throw new SecurityException();
        var names = new HashSet<>(rule.visible());
        if (actor.editor()) names.addAll(rule.editorOnly());
        return Set.copyOf(names);
    }

    private HubReadCache.Authority authority(PublishedAccess.Access actor) {
        var cookie = context.request().getCookie("q_session");
        if (cookie == null) throw new SecurityException();
        return HubReadCache.Authority.of(Digest.of(cookie.getValue()), actor, catalogue);
    }

    @GET
    @Path("layout")
    @Operation(operationId = "hubLayout")
    @APIResponse(responseCode = "200", description = "Authorized layout",
            headers = @Header(name = "ETag", schema = @Schema(implementation = String.class)),
            content = @Content(mediaType = MediaType.APPLICATION_JSON, schema = @Schema(implementation = HubSchema.Layout.class)))
    @APIResponse(responseCode = "304", description = "Authorized layout unchanged",
            headers = @Header(name = "ETag", schema = @Schema(implementation = String.class)))
    public Response layout(@QueryParam("definitionVersion") String version, @QueryParam("refresh") boolean refresh,
                           @HeaderParam("If-None-Match") String condition) {
        var actor = current(version);
        validateQuery(Set.of("definitionVersion", "refresh"));
        return cache.layout(authority(actor), refresh, () -> projectLayout(actor)).response(condition);
    }

    private void validateQuery(Set<String> supported) {
        var parameters = context.queryParams();
        for (var name : parameters.names()) {
            if (!supported.contains(name) || parameters.getAll(name).size() != 1) throw new IllegalArgumentException();
            if (name.equals("refresh") && !Set.of("true", "false").contains(parameters.get(name))) throw new IllegalArgumentException();
        }
    }

    private HubSchema.Layout projectLayout(PublishedAccess.Access actor) {
        var layout = HubSchema.compile(catalogue, HubSchema.JSON.readTree(actor.content()).path("layout"));
        var screens = new ArrayList<HubSchema.Screen>();
        var codes = new java.util.HashMap<String, List<String>>();
        var lookups = new java.util.HashMap<String, String>();
        layout.lookups().forEach((dataset, label) -> {
            if (catalogue.business().canLookup(actor.member(), actor.region(), dataset)) lookups.put(dataset, label);
        });
        for (var screen : layout.screens()) {
            if (!catalogue.business().canRead(actor.member(), actor.region(), screen.id())) continue;
            var names = fields(actor, screen.id());
            catalogue.business().read(actor.member(), actor.region(), screen.id(), names, Set.of());
            var visible = screen.fields().stream().filter(f -> names.contains(f.id())).toList();
            for (var field : visible) {
                if ("code".equals(field.type())) codes.put(field.list(), layout.codes().get(field.list()));
            }
            screens.add(new HubSchema.Screen(screen.id(), screen.title(), screen.type(), visible, screen.criteria()));
        }
        return new HubSchema.Layout(List.copyOf(screens), Map.copyOf(codes), Map.copyOf(lookups));
    }

    @GET
    @Path("{dataset}/rows")
    @Operation(operationId = "hubRows")
    @APIResponse(responseCode = "200", description = "Authorized page of at most 50 rows",
            headers = @Header(name = "ETag", schema = @Schema(implementation = String.class)),
            content = @Content(mediaType = MediaType.APPLICATION_JSON, schema = @Schema(implementation = Page.class)))
    @APIResponse(responseCode = "304", description = "Authorized page unchanged",
            headers = @Header(name = "ETag", schema = @Schema(implementation = String.class)))
    public Response read(@PathParam("dataset") String dataset, @QueryParam("definitionVersion") String version,
                     @QueryParam("after") String after, @QueryParam("id") String id,
                     @QueryParam("status") String status, @QueryParam("search") String search,
                     @QueryParam("region") String region, @QueryParam("customer") String customer,
                     @QueryParam("from") String from, @QueryParam("hideCancelled") boolean hideCancelled,
                     @QueryParam("product") String product, @QueryParam("lookup") boolean lookup,
                     @QueryParam("refresh") boolean refresh, @HeaderParam("If-None-Match") String condition) {
        var actor = current(version);
        boolean labels = lookup || dataset.equals("products") || dataset.equals("employees");
        var scope = labels ? catalogue.business().lookup(actor.member(), actor.region(), dataset)
                : catalogue.business().read(actor.member(), actor.region(), dataset, fields(actor, dataset), Set.of());
        var allowed = actor.member().options().getOrDefault(dataset, Set.of());
        boolean links = dataset.equals("associations");
        if (links && customer == null) throw new IllegalArgumentException();
        if (search != null && !allowed.contains("Search")
                || (status != null || customer != null && !links || region != null || from != null || hideCancelled)
                && !allowed.contains("Filter")) throw new SecurityException();
        if (dataset.equals("inventory") != (product != null)) throw new IllegalArgumentException();
        var supported = labels ? Set.of("definitionVersion", "after", "id", "lookup", "refresh")
                : Set.of("definitionVersion", "after", "id", "status", "search", "region", "customer", "from", "hideCancelled", "product", "refresh");
        validateQuery(supported);
        if (!dataset.equals("orders") && (status != null || search != null || customer != null && !links || region != null
                || from != null || hideCancelled)) throw new IllegalArgumentException();
        if (status != null && !HubSchema.CODES.get("order-status").contains(status)
                || region != null && !HubSchema.CODES.get("regions").contains(region)
                || search != null && search.length() > 128) throw new IllegalArgumentException();
        LocalDate date;
        try { date = from == null ? null : LocalDate.parse(from); }
        catch (java.time.DateTimeException invalid) { throw new IllegalArgumentException(); }
        var filter = new HubQueries.Filter(after == null ? 0 : rowKey(dataset, after, customer),
                id == null ? null : rowKey(dataset, id, customer), status, search, region,
                customer == null ? null : HubSchema.key("customers", customer), date, hideCancelled,
                product == null ? null : HubSchema.key("products", product), labels);
        long start = System.nanoTime();
        var result = cache.page(authority(actor), scope, filter, refresh, () -> operations.hubGeneration(dataset), () -> {
            var rows = queries.read(dataset, actor.region(), !labels && actor.editor(), filter);
            var projected = rows.stream().limit(HubQueries.PAGE_SIZE).map(scope::project).toList();
            return new Page(projected, rows.size() > HubQueries.PAGE_SIZE ? (String) projected.getLast().get("id") : null);
        });
        LOG.infof("Read provider=%s dataset=%s version=%d rows=%d cache=%s durationMs=%d", catalogue.provider().connection(),
                dataset, actor.version(), ((Page) result.body()).rows().size(), result.hit() ? "hit" : result.tag() == null ? "bypass" : "load",
                (System.nanoTime() - start) / 1_000_000);
        return result.response(condition);
    }

    private static long rowKey(String dataset, String id, String customer) {
        if (!dataset.equals("associations")) return HubSchema.key(dataset, id);
        var link = HubSchema.link(id);
        if (!link.customer().equals(customer)) throw new IllegalArgumentException();
        return link.product();
    }

    @POST
    @Path("{dataset}/changes")
    @Consumes(MediaType.APPLICATION_JSON)
    @Operation(operationId = "hubChanges")
    public Result change(@PathParam("dataset") String dataset, Batch body) {
        if (body == null || body.key == null || body.changes == null || body.changes.isEmpty()
                || body.changes.size() > 100) throw new IllegalArgumentException();
        var actor = current(body.definitionVersion);
        var by = guard.check(actor.subject());
        if (!actor.editor()) throw new SecurityException();
        if (dataset.equals("inventory") != (body.product != null)) throw new IllegalArgumentException();
        String partition = actor.region();
        if (body.product != null) partition += "/P" + HubSchema.key("products", body.product);
        var edits = new ArrayList<ChangeSet.Edit>();
        boolean links = dataset.equals("associations");
        String customer = null;
        for (var edit : body.changes) {
            if (edit == null || edit.action == null || edit.fields == null) throw new IllegalArgumentException();
            var action = ChangeSet.Action.valueOf(edit.action);
            if ((body.product != null || links) && action != ChangeSet.Action.UPDATE) throw new SecurityException();
            if (links) {
                if (customer == null) {
                    customer = HubSchema.link(edit.id).customer();
                    partition += "/" + customer;
                }
                HubSchema.checkLinkOption(actor.member().options().getOrDefault(dataset, Set.of()), edit.fields);
            }
            boolean insert = action == ChangeSet.Action.INSERT;
            if (insert ? edit.id != null || edit.version != null
                    : edit.version == null || !edit.version.matches("[1-9][0-9]{0,18}")) throw new IllegalArgumentException();
            catalogue.business().checkChange(actor.member(), actor.region(), dataset,
                    dev.mars.annper.access.BusinessPolicy.Command.valueOf(edit.action), edit.fields.keySet());
            edits.add(new ChangeSet.Edit(action, insert ? 0 : rowKey(dataset, edit.id, customer),
                    insert ? 0 : Long.parseLong(edit.version), HubSchema.values(dataset, edit.fields, insert)));
        }
        var batch = new ChangeSet(partition, edits);
        var target = targets.target(dataset);
        var request = new Submission(catalogue.provider().application(), actor.version(), dataset,
                UUID.fromString(body.key), batch, by);
        var reservation = operations.reserveCurrent(request, actor.revision());
        dev.mars.annper.changes.Operation operation;
        BusinessProvider.Result result;
        if (reservation instanceof Reservation.Accepted accepted) {
            operation = accepted.operation();
            long start = System.nanoTime();
            result = target.apply(accepted, batch);
            LOG.infof("Change operation=%s provider=%s dataset=%s version=%d rows=%d outcome=%s durationMs=%d",
                    operation.id(), catalogue.provider().connection(), dataset, actor.version(), result.rows().size(),
                    result.outcome(), (System.nanoTime() - start) / 1_000_000);
        } else if (reservation instanceof Reservation.Repeated repeated) {
            operation = repeated.earlier();
            result = switch (operation.outcome()) {
                case IN_PROGRESS, UNKNOWN, COMMITTED -> target.receipt(operation)
                        .orElse(new BusinessProvider.Result(Outcome.UNKNOWN, List.of()));
                default -> new BusinessProvider.Result(operation.outcome(), List.of());
            };
        } else throw new ConcurrentModificationException();
        if (operation.outcome() != result.outcome()) operations.settle(operation.id(), result.outcome());
        var prefix = links ? "A" + customer.substring(1) + "." : HubSchema.PREFIX.get(dataset);
        return new Result(operation.id().toString(), result.outcome().name(), result.rows().stream()
                .map(row -> new SavedRow(prefix + row.id(), Long.toString(row.version()))).toList());
    }
}
