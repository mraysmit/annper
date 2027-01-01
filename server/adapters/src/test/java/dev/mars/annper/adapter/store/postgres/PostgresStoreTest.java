package dev.mars.annper.adapter.store.postgres;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import dev.mars.annper.adapter.store.conformance.Engine;
import dev.mars.annper.adapter.store.conformance.StoreConformance;
import dev.mars.annper.authoring.StudioStore;
import dev.mars.annper.changes.Reservation;
import dev.mars.annper.changes.Submission;
import dev.mars.annper.preferences.WorkspaceStore.Scope;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.RequestContext;
import dev.mars.annper.values.SubjectId;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ConcurrentModificationException;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.Test;

/** Runs the common store tests on PostgreSQL and verifies PostgreSQL-specific behavior. */
class PostgresStoreTest extends StoreConformance {

    private final RequestContext author = new RequestContext(new SubjectId("author"), CorrelationId.create());
    private PostgresEngine engine;

    @Override
    protected Engine start() {
        engine = new PostgresEngine();
        return engine;
    }

    /** Holds a withdrawal open until the submission waits for it, then commits the withdrawal. */
    @Test
    void aSubmissionThatWaitedForAWithdrawalIsNotAdmitted() throws Exception {
        var application = publish("waiting");
        var submission = new Submission(application, 1, "orders:save", UUID.randomUUID(), Digest.of("input"), 1, author);
        try (var release = engine.source().getConnection()) {
            release.setAutoCommit(false);
            execute(release, "update publication set revision = revision + 1 where application = 'waiting'");
            execute(release, "update definition_state set state = 'WITHDRAWN' where application = 'waiting'");

            var answer = CompletableFuture.supplyAsync(() -> engine.open().operations().reserve(submission));
            while (!somebodyWaitsForALock()) Thread.sleep(20);
            release.commit();

            assertEquals(new Reservation.NotAdmitted(), answer.get());
        }
    }

    @Test
    void undoCannotEraseReservedCounts() throws Exception {
        var application = publish("counted");
        var submission = new Submission(application, 1, "orders:save", UUID.randomUUID(), Digest.of("batch"), 3, author);
        var accepted = (Reservation.Accepted) engine.open().operations().reserve(submission);
        try (var connection = engine.source().getConnection();
                var script = getClass().getResourceAsStream("/db/platform-undo/U1__platform_store.sql")) {
            connection.setAutoCommit(false);
            var sql = new String(script.readAllBytes(), StandardCharsets.UTF_8);
            var refused = assertThrows(SQLException.class, () -> execute(connection, sql));
            assertEquals("P0001", refused.getSQLState());
            connection.rollback();
        }
        assertEquals(accepted.operation(), engine.open().operations().find(accepted.operation().id()).orElseThrow());
    }

    @Test
    void versionsAndHistoryCannotBeRewritten() throws SQLException {
        publish("immutable");
        try (var connection = engine.source().getConnection()) {
            for (var sql : new String[] {
                    "update definition_version set content = 'changed' where application = 'immutable'",
                    "delete from definition_version where application = 'immutable'",
                    "update release_event set reason = 'changed' where application = 'immutable'",
                    "delete from release_event where application = 'immutable'"}) {
                var refused = assertThrows(SQLException.class, () -> execute(connection, sql), sql);
                assertEquals("P0001", refused.getSQLState(), sql);
            }
        }
    }

    @Test
    void unresolvedWorkEscalatesAndDuplicateDeliveryAdvancesOnlyOnce() throws Exception {
        var app = publish("ops");
        var operations = engine.open().operations();
        var reader = engine.open().operations();
        assertEquals(0, reader.hubGeneration("orders").orElseThrow());
        var submission = new Submission(app,1,"customers",UUID.randomUUID(),Digest.of("sample"),1,author);
        var id = ((Reservation.Accepted) operations.reserveCurrent(submission,1)).operation().id();
        assertEquals(java.util.OptionalLong.empty(), reader.hubGeneration("orders"));
        assertEquals(java.util.OptionalLong.empty(), reader.hubGeneration("customers"));
        assertEquals(0, reader.hubGeneration("inventory").orElseThrow());
        assertThrows(IllegalStateException.class, () -> operations.deliver(id));
        try (var connection = engine.source().getConnection()) {
            for (int attempt=0; attempt<8; attempt++) {
                execute(connection,"update operation set check_after=now() where id='" + id + "'");
                assertEquals(id, operations.claimChecks().getFirst().id());
                assertEquals(0, operations.claimChecks().size());
            }
            assertEquals("ATTENTION",operations.delivery(id).name());
            assertEquals("IN_PROGRESS",operations.find(id).orElseThrow().outcome().name());
            operations.settle(id,dev.mars.annper.changes.Outcome.UNKNOWN);
            assertEquals(java.util.OptionalLong.empty(), reader.hubGeneration("orders"));
            operations.settle(id,dev.mars.annper.changes.Outcome.COMMITTED);
            assertEquals(java.util.OptionalLong.empty(), reader.hubGeneration("orders"));
            operations.deliver(id);
            operations.deliver(id);
            assertEquals(1, reader.hubGeneration("orders").orElseThrow());
            assertEquals(1, reader.hubGeneration("customers").orElseThrow());
            assertEquals("DELIVERED",operations.delivery(id).name());
            try (var statement = connection.createStatement();
                 var rows = statement.executeQuery("select count(*),sum(generation) from hub_generation")) {
                rows.next();
                assertEquals(2,rows.getInt(1));
                assertEquals(2,rows.getInt(2));
            }
        }
    }

    @Test
    void grantDecisionsRequireTheCurrentAuditedProposalAndStatus() {
        var app = new ApplicationId("ops");
        var studio = new PostgresStudio(engine.source(), java.util.Set.of("first", "second"));
        var proposer = new RequestContext(new SubjectId("first"), CorrelationId.create());
        var approver = new RequestContext(new SubjectId("second"), CorrelationId.create());
        var role = StudioStore.Role.SUPPORT;
        var original = studio.run(app, proposer, tx -> {
            tx.grant("propose", "operator", role, null, "Incident response");
            return tx.grants().getFirst();
        });
        assertEquals("Incident response", original.proposalReason());
        var replacement = studio.run(app, proposer, tx -> {
            tx.grant("revoke", "operator", role, original.grantId(), "Withdrawn");
            tx.grant("propose", "operator", role, null, "Incident response");
            return tx.grants().getFirst();
        });
        assertNotEquals(original.grantId(), replacement.grantId());
        for (String action : List.of("approveGrant", "rejectGrant", "revoke")) {
            assertThrows(ConcurrentModificationException.class, () -> studio.run(app, approver, tx -> {
                tx.grant(action, "operator", role, original.grantId(), "Stale");
                return null;
            }));
        }
        assertThrows(ConcurrentModificationException.class, () -> studio.run(app, approver, tx -> {
            tx.grant("approveGrant", "operator", role, null, "Missing reference");
            return null;
        }));
        assertThrows(SecurityException.class, () -> studio.run(app, proposer, tx -> {
            tx.grant("approveGrant", "operator", role, replacement.grantId(), "Self approval");
            return null;
        }));
        var approved = studio.run(app, approver, tx -> {
            tx.grant("approveGrant", "operator", role, replacement.grantId(), "Checked");
            return tx.grants().getFirst();
        });
        assertEquals("second", approved.approver());
        assertNotEquals(replacement.grantId(), approved.grantId());
        assertThrows(ConcurrentModificationException.class, () -> studio.run(app, proposer, tx -> {
            tx.grant("revoke", "operator", role, replacement.grantId(), "Stale pending status");
            return null;
        }));
        studio.run(app, proposer, tx -> {
            tx.grant("revoke", "operator", role, approved.grantId(), "Finished");
            assertEquals(List.of(), tx.grants());
            return null;
        });
    }

    @Test
    void scheduledReleaseKeepsLiveVersionWhenAuthorityCompilerMetadataOrProviderChanges() throws Exception {
        var app = publish("schedule");
        var studio = new PostgresStudio(engine.source(), java.util.Set.of("first","second"));
        var reviewer = new RequestContext(new SubjectId("reviewer"),CorrelationId.create());
        try (var db = engine.source().getConnection()) {
            execute(db,"""
                    insert into studio_grant(subject,authority,proposed_by,approved_by) values
                    ('author','CONFIGURATOR','first','second'),('reviewer','REVIEW_LAYOUT','first','second')
                    """);
            studio.run(app,author,tx -> {
                tx.replace("candidate",java.util.Set.of("LAYOUT"),java.util.Set.of("author"));
                return null;
            });
            String compiler = "ops-extended.1/1.1.0";
            for (int attempt=0; attempt<5; attempt++) {
                studio.run(app,reviewer,tx -> { tx.review("LAYOUT","Checked"); return null; });
                studio.run(app,author,tx -> { tx.schedule(java.time.Instant.now().plusSeconds(60),"Publish",compiler); return null; });
                execute(db,"update studio_schedule set due_at=now() where application='schedule'");
                if (attempt==0) execute(db,"delete from studio_grant where subject='author'");
                int round = attempt;
                String worker = switch (round) {
                    case 2 -> "ops-inventory.1/1.1.0";
                    case 3 -> "ops-extended.1/2.0.0";
                    default -> compiler;
                };
                studio.publishDue(app, worker, (draft, published) -> {
                    assertEquals("candidate", draft.content());
                    assertEquals("content", published);
                    if (round == 4) throw new IllegalArgumentException("Invalid metadata");
                    assertEquals(1,round,"Invalid publisher or compiler must be rejected before the provider check");
                    throw new IllegalStateException("Provider changed");
                });
                if (attempt==0) execute(db,"insert into studio_grant values('author','CONFIGURATOR','first','second')");
                studio.run(app,author,tx -> {
                    assertEquals(null,tx.scheduledAt());
                    assertEquals(0,tx.draft().reviews().size());
                    assertEquals(1,tx.versions().size());
                    assertEquals("content",tx.published());
                    assertEquals("scheduleCancelled",tx.history().getFirst().action());
                    return null;
                });
            }
        }
    }

    @Test
    void filterRevisionsSurviveResetAndOnlyRestoreForTheSameUserAndDefinition() {
        var app = publish("filters");
        var daily = new PostgresWorkspace(engine.source());
        var east = new Scope(new SubjectId("east"), app, 1, 1, Digest.of("content"));
        var west = new Scope(new SubjectId("west"), app, 1, 1, Digest.of("content"));
        var value = "{\"status\":\"Draft\"}";
        assertEquals(0, daily.filters(east).revision());
        assertEquals(1, daily.replace(east, 0, value).revision());
        assertEquals(value, daily.filters(east).content());
        assertEquals(0, daily.filters(west).revision());
        assertThrows(ConcurrentModificationException.class, () -> daily.replace(east, 0, null));
        var releases = engine.open().releases();
        releases.add(app, "next", author);
        releases.save(releases.publication(app).publish(2), "New definition", author);
        var next = new Scope(east.subject(), app, 2, 2, Digest.of("next"));
        assertThrows(ConcurrentModificationException.class, () -> daily.replace(east, 1, value));
        assertEquals(true, daily.filters(next).stale());
        assertEquals(null, daily.filters(next).content());
        assertEquals(2, daily.replace(next, 1, null).revision());
        assertEquals(false, daily.filters(next).stale());
        assertThrows(ConcurrentModificationException.class, () -> daily.replace(next, 0, value));
        assertThrows(ConcurrentModificationException.class, () -> daily.replace(next, 1, value));
    }

    @Test
    void messagesRespectAudienceExpiryPriorityAndIndependentAcknowledgements() throws SQLException {
        var app = publish("notices");
        var daily = new PostgresWorkspace(engine.source());
        var east = new Scope(new SubjectId("east"), app, 1, 1, Digest.of("content"));
        var west = new Scope(new SubjectId("west"), app, 1, 1, Digest.of("content"));
        try (var connection = engine.source().getConnection()) {
            execute(connection, """
                insert into workspace_notice(application,recipient,kind,body,priority,starts_at,expires_at) values
                  ('notices',null,'notification','Everyone',1,now(),now()+interval '1 hour'),
                  ('notices','east','dialogNotice','East only',5,now(),now()+interval '1 hour'),
                  ('notices',null,'notification','Expired',1,now()-interval '1 day',now()),
                  ('notices',null,'notification','Future',1,now()+interval '1 day',now()+interval '2 days')
                """);
        }
        var inbox = daily.inbox(east);
        assertEquals(List.of("East only","Everyone"), inbox.stream().map(n -> n.text()).toList());
        assertEquals(false, daily.acknowledge(west, inbox.getFirst().id()));
        assertEquals(true, daily.acknowledge(east, inbox.getLast().id()));
        assertEquals(true, daily.acknowledge(east, inbox.getLast().id()));
        assertEquals(List.of(inbox.getFirst()), daily.inbox(east));
        assertEquals(List.of(inbox.getLast()), daily.inbox(west));
    }

    private ApplicationId publish(String name) {
        var application = new ApplicationId(name);
        var releases = engine.open().releases();
        releases.add(application, "content", author);
        releases.save(releases.publication(application).publish(1), "First release", author);
        return application;
    }

    private boolean somebodyWaitsForALock() throws SQLException {
        try (var connection = engine.source().getConnection(); var statement = connection.createStatement();
                var rows = statement.executeQuery("select from pg_stat_activity where wait_event_type = 'Lock'")) {
            return rows.next();
        }
    }

    private static void execute(Connection connection, String sql) throws SQLException {
        try (var statement = connection.createStatement()) {
            statement.execute(sql);
        }
    }
}
