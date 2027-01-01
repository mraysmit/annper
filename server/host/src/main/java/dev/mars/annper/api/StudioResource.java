package dev.mars.annper.api;

import dev.mars.annper.definition.ApplicationCatalogue;
import dev.mars.annper.definition.DefinitionReview;
import dev.mars.annper.definition.HubSchema;
import dev.mars.annper.definition.PolicyDraft;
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
import java.util.Objects;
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
                        boolean canPreview, Impact impact) {}

    /** The membership comparison includes active roles, screen switches and per-user overrides. */
    public record Impact(int addedUsers, int removedUsers, int changedUsers) {
        static Impact compare(ApplicationCatalogue catalogue, String published, String candidate) {
            var after = PolicyDraft.compileDefinition(catalogue, candidate).members();
            if (published == null) return new Impact(after.size(), 0, 0);
            var before = PolicyDraft.compileDefinition(catalogue, published).members();
            int common = 0, changed = 0;
            for (var user : after.entrySet()) {
                var previous = before.get(user.getKey());
                if (previous == null) continue;
                common++;
                if (!previous.equals(user.getValue())) changed++;
            }
            return new Impact(after.size() - common, before.size() - common, changed);
        }
    }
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
        String revision = Long.toString(tx.revision());
        var draft = author ? tx.draft() : null;
        String published = author ? tx.published() : null;
        Impact impact = null;
        if (draft != null) {
            try {
                impact = Impact.compare(catalogue, published, draft.content());
            } catch (IllegalArgumentException invalid) {
                // An incompatible draft must remain available for correction or emergency withdrawal.
            }
        }
        return new State(subject.value(), roles, roles.contains(Role.ADMIN) ? tx.grants() : List.of(),
                revision, draft, published,
                author ? HubSchema.template(catalogue).toString() : null,
                author || roles.contains(Role.SUPPORT) ? tx.versions() : List.of(),
                roles.contains(Role.SUPPORT) ? tx.history() : List.of(), author ? tx.scheduledAt() : null,
                previewEnabled && roles.contains(Role.CONFIGURATOR), impact);
    }

    @POST
    @Consumes(MediaType.APPLICATION_JSON)
    @Operation(operationId = "studioCommand")
    public State apply(Command command) {
        var by = guard.check(access.subject());
        if (command == null || command.action == null || command.reason == null
                || command.reason.isBlank() || command.reason.length() > 500) throw new IllegalArgumentException();
        record Outcome(State state, RuntimeException failure) {}
        var result = store.run(catalogue.provider().application(), by, tx -> {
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
                default -> {
                    try {
                        tx.audit(command.action, edit(tx, command, by.subject()), command.reason);
                    } catch (FailedRecheck failed) {
                        tx.invalidateReviews(command.generation + " " + command.digest,
                                "Recheck failed: " + failed.cause.getClass().getSimpleName());
                        return new Outcome(null, failed.cause);
                    }
                }
            }
            return new Outcome(state(tx, by.subject()), null);
        });
        // Commit expired approvals, schedule cancellation and the audit event before reporting the failed check.
        if (result.failure() != null) throw result.failure();
        return result.state();
    }

    private static final class FailedRecheck extends RuntimeException {
        private final RuntimeException cause;
        FailedRecheck(RuntimeException cause) {
            super(cause);
            this.cause = cause;
        }
    }

    private String edit(Transaction tx, Command command, SubjectId actor) {
        boolean release = command.action.equals("withdraw") || command.action.equals("rollback");
        var roles = tx.roles();
        if (release && !roles.contains(Role.CONFIGURATOR)) throw new SecurityException();
        if (!Long.toString(tx.revision()).equals(command.revision)) throw new ConcurrentModificationException();
        var draft = tx.draft();
        if (!Objects.equals(draft == null ? null : draft.generation(), command.generation)
                || !Objects.equals(draft == null ? null : draft.digest(), command.digest)) {
            throw new ConcurrentModificationException();
        }
        if (release) return changePublication(tx, command, actor, draft);
        if (draft == null) {
            if (!roles.contains(Role.CONFIGURATOR)) throw new SecurityException();
            if (!command.action.equals("create")) throw new ConcurrentModificationException();
            var previous = tx.published();
            boolean initial = previous == null;
            String source = initial ? HubSchema.template(catalogue).toString() : previous;
            var compiled = definitions.compile(source);
            tx.replace(compiled.content(), DefinitionReview.required(catalogue, previous, compiled), Set.of(actor.value()));
            return compiled.digest().value();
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
        if (command.version != null && (command.action.equals("publish") || command.action.equals("schedule"))
                && command.version != tx.versions().stream().mapToInt(StudioStore.Version::number).max().orElse(0) + 1) {
            throw new ConcurrentModificationException();
        }
        boolean review = command.action.equals("review");
        if (review) {
            if (command.area == null || !StudioStore.ALL_AREAS.contains(command.area) || !draft.areas().contains(command.area)
                    || !roles.contains(Role.valueOf("REVIEW_" + command.area)) || draft.contributors().contains(actor.value())) {
                throw new SecurityException();
            }
        } else if (!roles.contains(Role.CONFIGURATOR)) {
            throw new SecurityException();
        }
        if (tx.scheduledAt() != null && !command.action.equals("validate")) throw new ConcurrentModificationException();
        var published = tx.published();
        try {
            DefinitionReview.verify(catalogue, draft, published);
            provider.verify();
        } catch (SecurityException | IllegalStateException | IllegalArgumentException
                | dev.mars.annper.values.StoreUnavailable invalid) {
            throw new FailedRecheck(invalid);
        }
        if (review) {
            tx.review(command.area, command.reason);
            return reference + " " + command.area;
        }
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

    private String changePublication(Transaction tx, Command command, SubjectId actor, StudioStore.Draft draft) {
        if (command.version == null || !Objects.equals(command.scheduledAt, tx.scheduledAt())) {
            throw new ConcurrentModificationException();
        }
        var target = tx.versions().stream().filter(v -> v.number() == command.version)
                .findFirst().orElseThrow(ConcurrentModificationException::new);
        String reference = catalogue.provider().application().value() + " version " + target.number() + " " + target.digest();
        if (command.action.equals("withdraw")) {
            if (!target.state().equals("PUBLISHED")) throw new ConcurrentModificationException();
            tx.withdraw(command.version, command.scheduledAt, command.reason);
            return reference;
        }
        if (!target.state().equals("SUPERSEDED") || draft != null && command.scheduledAt == null) {
            throw new ConcurrentModificationException();
        }
        var version = releases.version(catalogue.provider().application(), command.version)
                .orElseThrow(ConcurrentModificationException::new);
        var restored = definitions.compile(version.content());
        if (!restored.digest().equals(version.digest()) || !restored.content().equals(version.content())) {
            throw new SecurityException();
        }
        var areas = DefinitionReview.required(catalogue, tx.published(), restored);
        if (areas.contains("SECURITY")) {
            if (draft != null) throw new ConcurrentModificationException();
            tx.replace(restored.content(), areas, Set.of(actor.value()));
            return "Review required for " + reference;
        }
        provider.verify();
        tx.rollback(command.version, command.scheduledAt, command.reason);
        return reference;
    }
}
