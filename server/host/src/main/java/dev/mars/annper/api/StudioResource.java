package dev.mars.annper.api;

import dev.mars.annper.definition.ApplicationCatalogue;
import dev.mars.annper.definition.DefinitionReview;
import dev.mars.annper.definition.HubSchema;
import dev.mars.annper.authoring.StudioStore;
import dev.mars.annper.authoring.StudioStore.Role;
import dev.mars.annper.authoring.StudioStore.Transaction;
import dev.mars.annper.query.HubQueries;
import dev.mars.annper.release.ReleaseStore;
import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.RequestContext;
import dev.mars.annper.values.SubjectId;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import java.util.ConcurrentModificationException;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.eclipse.microprofile.openapi.annotations.Operation;

@Path("/api/v1/studio")
@Produces(MediaType.APPLICATION_JSON)
public class StudioResource {
    @Inject PublishedAccess access;
    @Inject ApplicationCatalogue catalogue;
    @Inject StudioStore store;
    @Inject ReleaseStore releases;
    @Inject MutationGuard guard;
    @Inject DefinitionReleases definitions;
    @Inject HubQueries provider;
    @org.eclipse.microprofile.config.inject.ConfigProperty(name = "annper.studio.preview", defaultValue = "false")
    boolean previewEnabled;

    public record State(String subject, Set<Role> roles, List<StudioStore.Grant> grants,
                        String revision, StudioStore.Draft draft, String published, String template,
                        List<StudioStore.Version> versions, List<StudioStore.Event> history, String scheduledAt,
                        boolean canPreview) {}
    public record Command(String action, String reason, String subject, Role role, String generation,
                          String digest, String revision, String area, String document, Integer version, String scheduledAt,
                          String grantId) {}

    public record PreviewRequest(String revision, String generation, String digest, String screen, String role) {}
    public record PreviewResult(PreviewRequest candidate, boolean active, List<HubSchema.Field> fields,
                                List<String> options, List<Map<String,Object>> rows) {}

    @POST @Path("preview")
    @Consumes(MediaType.APPLICATION_JSON)
    @Operation(operationId = "previewDraft", summary = "Preview a saved Operations Hub draft with synthetic EU data")
    public PreviewResult preview(PreviewRequest request) {
        var by = guard.check(access.subject());
        if (!previewEnabled) throw new SecurityException();
        if (request == null) throw new IllegalArgumentException();
        return store.run(catalogue.provider().application(), by, tx -> {
            if (!tx.roles().contains(Role.CONFIGURATOR)) throw new SecurityException();
            if (!Long.toString(tx.revision()).equals(request.revision())) throw new ConcurrentModificationException();
            var result = DraftPreview.render(catalogue, tx.draft(), request);
            tx.audit("preview", request.generation() + " " + request.digest(),
                    "Synthetic EU " + request.screen() + " " + request.role() + (result.active() ? "" : " inactive"));
            return result;
        });
    }

    public record DiagnosticLookup(String correlationId) {}
    public record DiagnosticResult(String provider, List<StudioStore.SaveDiagnostic> saves, boolean more) {}

    @POST @Path("diagnostics")
    @Consumes(MediaType.APPLICATION_JSON)
    @Operation(operationId = "diagnoseSave", summary = "Audit and return up to 20 matching Operations Hub saves for support")
    public DiagnosticResult diagnose(DiagnosticLookup request) {
        var by = guard.check(access.subject());
        if (request == null || request.correlationId == null) throw new IllegalArgumentException();
        var reference = new CorrelationId(UUID.fromString(request.correlationId));
        if (!reference.toString().equalsIgnoreCase(request.correlationId)) throw new IllegalArgumentException();
        var provider = catalogue.provider();
        try {
            var rows = store.diagnose(provider.application(), by, reference);
            return new DiagnosticResult(provider.connection(), rows.stream().limit(20).toList(), rows.size() > 20);
        } catch (IllegalStateException | dev.mars.annper.values.StoreUnavailable unavailable) {
            // The independent sink must never include database error text, request bodies or the subject.
            org.jboss.logging.Logger.getLogger(StudioResource.class).warn("Support lookup failed before audit commit");
            throw unavailable;
        }
    }

    @GET
    @Operation(operationId = "studioState")
    public State read() {
        var by = new RequestContext(access.subject(), CorrelationId.create());
        return store.run(catalogue.provider().application(), by, tx -> state(tx, by.subject()));
    }

    private State state(Transaction tx, SubjectId subject) {
        var roles = tx.roles();
        boolean author = roles.stream().anyMatch(role -> switch (role) {
            case ADMIN, SUPPORT, INTEGRATION -> false;
            default -> true;
        });
        return new State(subject.value(), roles, roles.contains(Role.ADMIN) ? tx.grants() : List.of(),
                Long.toString(tx.revision()), author ? tx.draft() : null, author ? tx.published() : null,
                author ? HubSchema.template(catalogue).toString() : null,
                author || roles.contains(Role.SUPPORT) ? tx.versions() : List.of(),
                roles.contains(Role.SUPPORT) ? tx.history() : List.of(), author ? tx.scheduledAt() : null,
                previewEnabled && roles.contains(Role.CONFIGURATOR));
    }

    @POST
    @Consumes(MediaType.APPLICATION_JSON)
    @Operation(operationId = "studioCommand")
    public State apply(Command command) {
        var by = guard.check(access.subject());
        if (command == null || command.action == null || command.reason == null
                || command.reason.isBlank() || command.reason.length() > 500) throw new IllegalArgumentException();
        return store.run(catalogue.provider().application(), by, tx -> {
            switch (command.action) {
                case "propose", "approveGrant", "rejectGrant", "revoke" -> {
                    if (command.role == null || command.subject == null) throw new IllegalArgumentException();
                    var target = new SubjectId(command.subject);
                    tx.grant(command.action, target.value(), command.role, command.grantId, command.reason);
                }
                case "terminate" -> {
                    if (command.subject == null) throw new IllegalArgumentException();
                    tx.terminate(new SubjectId(command.subject).value());
                    tx.audit(command.action, command.subject, command.reason);
                }
                default -> tx.audit(command.action, edit(tx, command, by.subject()), command.reason);
            }
            return state(tx, by.subject());
        });
    }

    private String edit(Transaction tx, Command command, SubjectId actor) {
        if (!Long.toString(tx.revision()).equals(command.revision)) throw new ConcurrentModificationException();
        var draft = tx.draft();
        var roles = tx.roles();
        if (draft == null) {
            if (command.generation != null || command.digest != null) throw new ConcurrentModificationException();
            if (!roles.contains(Role.CONFIGURATOR)) throw new SecurityException();
            if (command.action.equals("rollback") && command.version != null) {
                var version = releases.version(catalogue.provider().application(), command.version)
                        .orElseThrow(ConcurrentModificationException::new);
                if (tx.versions().stream().noneMatch(v -> v.number() == command.version && v.state().equals("SUPERSEDED"))) {
                    throw new ConcurrentModificationException();
                }
                var restored = definitions.compile(version.content());
                if (!restored.digest().equals(version.digest())) throw new SecurityException();
                var areas = DefinitionReview.required(catalogue, tx.published(), restored);
                if (areas.contains("SECURITY")) {
                    tx.replace(restored.content(), areas, Set.of(actor.value()));
                    return "Review required for version " + command.version + " " + version.digest().value();
                }
                provider.verify();
                tx.rollback(command.version, command.reason);
                return version.digest().value();
            }
            if (!command.action.equals("create")) throw new ConcurrentModificationException();
            var previous = tx.published();
            boolean initial = previous == null;
            String source = initial ? HubSchema.template(catalogue).toString() : previous;
            var compiled = definitions.compile(source);
            tx.replace(compiled.content(), DefinitionReview.required(catalogue, previous, compiled), Set.of(actor.value()));
            return compiled.digest().value();
        }
        if (!draft.generation().equals(command.generation) || !draft.digest().equals(command.digest)) {
            throw new ConcurrentModificationException();
        }
        String reference = draft.generation() + " " + draft.digest();
        if (command.action.equals("save")) {
            if (!roles.contains(Role.CONFIGURATOR) && !roles.contains(Role.SECURITY) && !roles.contains(Role.DATABASE)) {
                throw new SecurityException();
            }
            if (command.document == null || command.document.length() > 500000) throw new IllegalArgumentException();
            var compiled = definitions.compile(command.document);
            var next = HubSchema.JSON.readTree(compiled.content());
            var old = HubSchema.JSON.readTree(draft.content());
            if (!next.has("layout")) throw new IllegalArgumentException("/layout: required");
            var changed = DefinitionReview.edits(old, next);
            for (var area : changed) {
                var required = switch (area) {
                    case "LAYOUT" -> Role.CONFIGURATOR;
                    case "SECURITY" -> Role.SECURITY;
                    case "CONNECTION" -> Role.DATABASE;
                    default -> throw new SecurityException();
                };
                if (!roles.contains(required)) throw new SecurityException();
            }
            var areas = new HashSet<>(draft.areas());
            areas.addAll(changed);
            areas.addAll(DefinitionReview.required(catalogue, tx.published(), compiled));
            if (changed.isEmpty()) {
                if (!compiled.digest().value().equals(draft.digest())) throw new SecurityException();
                if (areas.equals(draft.areas())) return reference;
            }
            var contributors = new HashSet<>(draft.contributors());
            contributors.add(actor.value());
            tx.replace(compiled.content(), areas, contributors);
            return tx.draft().generation() + " " + compiled.digest().value() + " " + areas;
        }
        if (command.action.equals("cancelSchedule")) {
            if (!roles.contains(Role.CONFIGURATOR)) throw new SecurityException();
            if (command.scheduledAt == null || !command.scheduledAt.equals(tx.scheduledAt())) throw new ConcurrentModificationException();
            tx.cancel();
            return reference + " " + command.scheduledAt;
        }
        if (!Set.of("review", "publish", "validate", "schedule").contains(command.action)) throw new IllegalArgumentException();
        DefinitionReview.verify(catalogue, draft, tx.published());
        if (command.action.equals("review")) {
            if (command.area == null || !draft.areas().contains(command.area)) throw new SecurityException();
            tx.review(command.area, command.reason);
            return reference + " " + command.area;
        }
        if (!roles.contains(Role.CONFIGURATOR)) throw new SecurityException();
        if (tx.scheduledAt() != null && !command.action.equals("validate")) throw new ConcurrentModificationException();
        provider.verify();
        if (command.action.equals("schedule")) {
            if (command.scheduledAt == null) throw new IllegalArgumentException();
            try {
                tx.schedule(java.time.Instant.parse(command.scheduledAt), command.reason, catalogue.compilerIdentity());
            } catch (java.time.DateTimeException invalid) {
                throw new IllegalArgumentException("/scheduledAt: invalid");
            }
            return reference + " " + command.scheduledAt;
        }
        if (command.action.equals("publish")) tx.publish(command.reason);
        return reference;
    }
}
