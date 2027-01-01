package dev.mars.annper.adapter.store.postgres;

import dev.mars.annper.authoring.StudioStore;
import dev.mars.annper.release.Publication;
import dev.mars.annper.release.PublicationState;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.RequestContext;
import java.util.ConcurrentModificationException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.function.Function;
import javax.sql.DataSource;

public final class PostgresStudio implements StudioStore {
    private final Database db;
    private final Set<String> bootstrap;

    public PostgresStudio(DataSource source, Set<String> administrators) {
        db = new Database(source);
        bootstrap = Set.copyOf(administrators);
        if (!bootstrap.isEmpty() && (bootstrap.size() < 2 || bootstrap.stream().anyMatch(String::isBlank))) {
            throw new IllegalArgumentException("Configure two distinct bootstrap administrators");
        }
    }

    @Override
    public <T> T run(ApplicationId application, RequestContext by, Function<Transaction, T> action) {
        return locked(application, by, tx -> {
            if (tx.roles().isEmpty()) throw new SecurityException();
            return action.apply(tx);
        });
    }

    private <T> T locked(ApplicationId application, RequestContext by, Function<Tx, T> action) {
        if (bootstrap.size() < 2) throw new SecurityException();
        return db.transaction(sql -> {
            // Serialize administrative changes across hosts, including the first draft with no row to lock.
            sql.first("select pg_advisory_xact_lock(72023004)", row -> true);
            return action.apply(new Tx(sql, application, by, bootstrap));
        });
    }

    @Override
    public List<SaveDiagnostic> diagnose(ApplicationId application, RequestContext by, CorrelationId reference) {
        List<SaveDiagnostic> result = locked(application, by, tx -> {
            if (!tx.roles().contains(Role.SUPPORT)) {
                tx.audit("diagnosticDenied", reference.toString(), "Support role required");
                return null;
            }
            // Correlation IDs can be supplied by the client. Never assume uniqueness or use them as authorization.
            var rows = tx.sql.query("""
                    select o.id, o.subject, o.scope, o.version, o.accepted_at, o.outcome, o.check_attempts,
                           floor(extract(epoch from (o.settled_at - o.accepted_at))*1000)::bigint as duration_ms,
                           %s as delivery
                    from operation o left join hub_change_event e on e.operation_id=o.id
                    where o.application=? and o.correlation_id=? and o.scope in ('orders','customers','inventory','associations')
                    order by o.accepted_at desc, o.id limit 21
                    """.formatted(PostgresOperations.DELIVERY), row -> new SaveDiagnostic(row.getString("id"),
                            Digest.of(application.value() + "/" + row.getString("subject")).value().substring(0,24),
                            row.getString("scope"), row.getInt("version"), Sql.instant(row,"accepted_at").toString(),
                            row.getString("duration_ms"), row.getString("outcome"), row.getInt("check_attempts"),
                            "DELIVERED".equals(row.getString("delivery")), row.getString("delivery")), application.value(), reference.value());
            tx.audit("diagnosticLookup", reference.toString(), rows.isEmpty() ? "No match" : "Save status");
            return rows;
        });
        // Throw only after the denial has been durably audited.
        if (result == null) throw new SecurityException();
        return result;
    }

    @Override
    public void publishDue(ApplicationId application, String compiler, BiConsumer<Draft, String> verify) {
        if (bootstrap.size() < 2) return;
        db.transaction(sql -> {
            if (sql.first("select 1 from studio_schedule where application=? and due_at<=now()",
                    row -> true, application.value()).isEmpty()) return null;
            sql.first("select pg_advisory_xact_lock(72023004)", row -> true);
            record Scheduled(RequestContext by, String reason, String generation, String digest, long base, String compiler) {}
            var scheduled = sql.first("select * from studio_schedule where application=? and due_at<=now() for update",
                    row -> new Scheduled(Sql.context(row,"publisher"), row.getString("reason"), row.getString("generation"),
                            row.getString("digest"), row.getLong("base_revision"), row.getString("compiler")),
                    application.value()).orElse(null);
            if (scheduled == null) return null;
            var tx = new Tx(sql,application,scheduled.by(),bootstrap);
            try {
                var draft = tx.draft();
                if (draft == null || !draft.generation().equals(scheduled.generation())
                        || !scheduled.digest().equals(draft.digest()) || !Digest.of(draft.content()).value().equals(draft.digest())
                        || scheduled.base() != tx.revision() || !scheduled.compiler().equals(compiler)) {
                    throw new ConcurrentModificationException();
                }
                tx.requireReady(draft);
                verify.accept(draft, tx.published());
            } catch (SecurityException | ConcurrentModificationException | IllegalStateException | IllegalArgumentException
                    | dev.mars.annper.values.StoreUnavailable invalid) {
                String reason = scheduled.compiler().equals(compiler)
                        ? "Recheck failed: " + invalid.getClass().getSimpleName()
                        : "Catalogue or compiler changed";
                tx.invalidateReviews(scheduled.generation() + " " + scheduled.digest(), reason);
                return null;
            }
            tx.publish(scheduled.reason());
            tx.audit("scheduledPublication", scheduled.digest(), scheduled.reason());
            return null;
        });
    }

    private record Tx(Sql sql, ApplicationId app, RequestContext by, Set<String> bootstrap) implements Transaction {
        private String actor() { return by.subject().value(); }

        private boolean admin(String id) {
            return bootstrap.contains(id) || sql.first("""
                    select 1 from studio_grant where subject=? and authority='ADMIN' and approved_by is not null
                    """, row -> true, id).isPresent();
        }

        public Set<Role> roles() {
            var roles = new HashSet<>(sql.query("""
                    select authority from studio_grant where subject=? and approved_by is not null
                    """, row -> Role.valueOf(row.getString(1)), actor()));
            if (bootstrap.contains(actor())) roles.add(Role.ADMIN);
            return Set.copyOf(roles);
        }

        // Proposals and their append-only audit events commit together under the Studio lock.
        // A new proposal has a new event ID even when actor, subject, role and reason are identical.
        private static final String GRANTS = """
                select g.subject, g.authority, g.proposed_by, g.approved_by, p.id, p.reason
                from studio_grant g
                join (select distinct on (detail) detail, actor, id, reason from studio_event
                      where action='propose' order by detail, id desc) p
                  on p.detail=g.subject || ' ' || g.authority and p.actor=g.proposed_by
                """;

        private static Grant readGrant(java.sql.ResultSet row) throws java.sql.SQLException {
            String approver = row.getString("approved_by");
            String id = Digest.of(row.getString("id") + (approver == null ? "/pending" : "/active")).value();
            return new Grant(row.getString("subject"), Role.valueOf(row.getString("authority")),
                    row.getString("proposed_by"), approver, id, row.getString("reason"));
        }

        public List<Grant> grants() {
            return sql.query(GRANTS + " order by g.subject, g.authority", Tx::readGrant);
        }

        public void grant(String action, String subject, Role role, String grantId, String reason) {
            if (!admin(actor()) || subject.equals(actor()) || role == Role.ADMIN && bootstrap.contains(subject)) {
                throw new SecurityException();
            }
            if (!action.equals("propose")) {
                var current = sql.first(GRANTS + " where g.subject=? and g.authority=? for update of g",
                        Tx::readGrant, subject, role.name()).orElseThrow(ConcurrentModificationException::new);
                if (!current.grantId().equals(grantId)) throw new ConcurrentModificationException();
                if (!action.equals("revoke")) {
                    if (current.approver() != null) throw new ConcurrentModificationException();
                    if (actor().equals(current.proposer()) || !admin(current.proposer())) throw new SecurityException();
                }
            }
            int count = switch (action) {
                case "propose" -> sql.update("""
                        insert into studio_grant(subject,authority,proposed_by) values(?,?,?) on conflict do nothing
                        """, subject, role.name(), actor());
                case "approveGrant" -> sql.update("update studio_grant set approved_by=? where subject=? and authority=?",
                        actor(), subject, role.name());
                case "rejectGrant" -> sql.update("delete from studio_grant where subject=? and authority=?", subject, role.name());
                case "revoke" -> {
                    if (role == Role.CONFIGURATOR) {
                        sql.update("delete from studio_schedule where publisher=?",subject);
                    }
                    if (role.name().startsWith("REVIEW_")) {
                        sql.update("""
                                delete from studio_schedule where application in
                                (select application from studio_review where reviewer=? and area=?)
                                """, subject, role.name().substring(7));
                        sql.update("delete from studio_review where reviewer=? and area=?", subject, role.name().substring(7));
                    }
                    if (role == Role.ADMIN) {
                        sql.update("delete from studio_grant where proposed_by=? and approved_by is null", subject);
                    }
                    yield sql.update("delete from studio_grant where subject=? and authority=?", subject, role.name());
                }
                default -> throw new IllegalArgumentException();
            };
            if (count != 1) throw new ConcurrentModificationException();
            audit(action, subject + " " + role, reason);
        }

        public void terminate(String subject) {
            if (!roles().contains(Role.SECURITY)) throw new SecurityException();
            sql.update("delete from web_session where subject_digest=?", Digest.of(subject).value());
        }

        public Draft draft() {
            var reviews = sql.query("""
                    select r.area,r.reviewer,r.reason from studio_review r
                    join studio_draft d using(application,generation,digest)
                    join studio_grant g on g.subject=r.reviewer and g.authority='REVIEW_'||r.area
                    where application=? and g.approved_by is not null order by r.area
                    """, row -> new Review(row.getString(1), row.getString(2), row.getString(3)), app.value());
            return sql.first("""
                    select * from studio_draft where application=?
                    """, row -> {
                if (row.getLong("base_revision") != revision()) throw new ConcurrentModificationException();
                return new Draft(row.getString("generation"), row.getString("digest"), row.getString("content"),
                        Set.of((String[]) row.getArray("contributors").getArray()),
                        Set.of((String[]) row.getArray("areas").getArray()), List.copyOf(reviews));
            }, app.value()).orElse(null);
        }

        public String published() {
            return sql.first("""
                    select content from definition_version join definition_state using(application, version)
                    where application=? and state='PUBLISHED'
                    """, row -> row.getString(1), app.value()).orElse(null);
        }

        public long revision() {
            return sql.first("select revision from publication where application=? for update",
                    row -> row.getLong(1), app.value()).orElse(0L);
        }

        public List<Version> versions() {
            return sql.query("""
                    select version,state,digest from definition_version join definition_state using(application, version)
                    where application=? order by version desc
                    """, row -> new Version(row.getInt(1), row.getString(2), row.getString(3)), app.value());
        }

        public List<Event> history() {
            return sql.query("select * from studio_event order by id desc limit 50", row ->
                    new Event(Sql.instant(row,"happened_at").toString(), row.getString("actor"),
                            row.getString("action"), row.getString("detail"), row.getString("reason")));
        }

        public void replace(String content, Set<String> areas, Set<String> contributors) {
            sql.update("delete from studio_draft where application=?", app.value());
            sql.update("""
                    insert into studio_draft(application, generation, base_revision, content, digest, contributors, areas)
                    values (?,nextval('studio_generation'),?,?,?,?,?)
                    """, app.value(), revision(), content, Digest.of(content).value(), contributors, areas);
        }

        public void review(String area, String reason) {
            var draft = draft();
            if (!draft.areas().contains(area) || !roles().contains(Role.valueOf("REVIEW_" + area))
                    || draft.contributors().contains(actor())) throw new SecurityException();
            if (sql.update("""
                    insert into studio_review(application,generation,digest,area,reviewer,reason)
                    select application,generation,digest,?,?,? from studio_draft where application=?
                    on conflict do nothing
                    """, area, actor(), reason, app.value()) != 1) throw new ConcurrentModificationException();
        }

        public void invalidateReviews(String reference, String reason) {
            boolean cancelled = sql.update("delete from studio_schedule where application=?", app.value()) != 0;
            int reviews = sql.update("delete from studio_review where application=?", app.value());
            if (cancelled || reviews != 0) {
                // A confirmation opened before the failed check must not be replayed after recovery.
                sql.update("update studio_draft set generation=nextval('studio_generation') where application=?", app.value());
            }
            audit(cancelled ? "scheduleCancelled" : "validationFailed", reference, reason);
        }

        private Publication publication() {
            long revision = revision();
            var states = new HashMap<Integer, PublicationState>();
            versions().forEach(v -> states.put(v.number(), PublicationState.valueOf(v.state())));
            return new Publication(app, revision, states);
        }

        private void requireReady(Draft draft) {
            if (!roles().contains(Role.CONFIGURATOR) || draft.areas().isEmpty() || !ALL_AREAS.containsAll(draft.areas())
                    || draft.reviews().size() != draft.areas().size()
                    || draft.reviews().stream().anyMatch(r -> !draft.areas().contains(r.area())
                            || draft.contributors().contains(r.reviewer()) || actor().equals(r.reviewer()))) {
                throw new SecurityException();
            }
        }

        public String scheduledAt() {
            return sql.first("select due_at from studio_schedule where application=?",
                    row -> Sql.instant(row,"due_at").toString(), app.value()).orElse(null);
        }

        public void schedule(java.time.Instant when, String reason, String compiler) {
            requireReady(draft());
            if (sql.update("""
                    insert into studio_schedule(application,generation,base_revision,digest,publisher,correlation_id,reason,due_at,compiler)
                    select application,generation,base_revision,digest,?,?,?,?,? from studio_draft
                    where application=? and ? > clock_timestamp() on conflict do nothing
                    """, actor(), by.correlation().value(), reason, when.atOffset(java.time.ZoneOffset.UTC),
                    compiler, app.value(), when.atOffset(java.time.ZoneOffset.UTC)) != 1) throw new ConcurrentModificationException();
        }

        public void cancel() {
            if (sql.update("delete from studio_schedule where application=?",app.value()) != 1)
                throw new ConcurrentModificationException();
        }

        public void publish(String reason) {
            var draft = draft();
            requireReady(draft);
            var version = PostgresReleases.add(sql, app, draft.content(), by);
            if (!PostgresReleases.save(sql, publication().publish(version.number()), reason, by)) {
                throw new ConcurrentModificationException();
            }
            sql.update("delete from studio_draft where application=?", app.value());
        }

        public void rollback(int version, String scheduledAt, String reason) {
            changePublication(version, scheduledAt, reason, false);
        }

        public void withdraw(int version, String scheduledAt, String reason) {
            changePublication(version, scheduledAt, reason, true);
        }

        private void changePublication(int version, String expectedSchedule, String reason, boolean withdraw) {
            if (!roles().contains(Role.CONFIGURATOR)) throw new SecurityException();
            var current = publication();
            var pending = draft();
            if (current.active().isEmpty() || !Objects.equals(expectedSchedule, scheduledAt())
                    || current.versions().get(version) != (withdraw ? PublicationState.PUBLISHED : PublicationState.SUPERSEDED)
                    || !withdraw && pending != null && expectedSchedule == null) {
                throw new ConcurrentModificationException();
            }
            // Never make an emergency stop depend on the availability of the business database.
            String recovery = pending == null ? published() : pending.content();
            var changed = withdraw ? current.withdraw(version) : current.rollBackTo(version);
            if (!PostgresReleases.save(sql, changed, reason, by)) {
                throw new ConcurrentModificationException();
            }
            if (expectedSchedule != null) {
                audit("scheduleCancelled", pending.generation() + " " + pending.digest() + " " + expectedSchedule,
                        "Version " + current.active().orElseThrow() + " withdrawn");
            }
            if (withdraw || pending != null) {
                // A new base needs a new generation. Replacing the draft also removes its approvals and schedule.
                var contributors = new HashSet<String>();
                if (pending != null) contributors.addAll(pending.contributors());
                contributors.add(actor());
                replace(recovery, ALL_AREAS, contributors);
            }
        }

        public void audit(String action, String detail, String reason) {
            int inserted = sql.update("""
                    insert into studio_event(actor,correlation_id,action,detail,reason) values(?,?,?,?,?)
                    """, actor(), by.correlation().value(), action, detail, reason);
            if (inserted != 1) throw new IllegalStateException("Audit event not recorded");
        }
    }
}
