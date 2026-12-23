package dev.mars.annper.adapter.store.postgres;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import dev.mars.annper.adapter.store.conformance.Engine;
import dev.mars.annper.adapter.store.conformance.StoreConformance;
import dev.mars.annper.changes.Reservation;
import dev.mars.annper.changes.Submission;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.RequestContext;
import dev.mars.annper.values.SubjectId;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.Test;

/** Runs the common store tests on PostgreSQL, and checks two promises that only its own SQL can break. */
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
        var submission = new Submission(application, 1, "orders:save", UUID.randomUUID(), Digest.of("input"), author);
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
