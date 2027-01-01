package dev.mars.annper.adapter.store.postgres;

import static org.junit.jupiter.api.Assertions.*;

import dev.mars.annper.authoring.StudioStore;
import dev.mars.annper.changes.Outcome;
import dev.mars.annper.changes.Reservation;
import dev.mars.annper.changes.Submission;
import dev.mars.annper.release.PublicationState;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.RequestContext;
import dev.mars.annper.values.SubjectId;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ConcurrentModificationException;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.Timeout;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@Timeout(60)
class PostgresStudioTest {
    private final RequestContext maker = by("maker");
    private PostgresEngine engine;
    private StudioStore studio;

    @BeforeAll
    void start() throws SQLException {
        engine = new PostgresEngine();
        studio = new PostgresStudio(engine.source(), Set.of("first", "second"));
        try (var db = engine.source().getConnection(); var statement = db.createStatement()) {
            statement.execute("""
                    insert into studio_grant values
                    ('maker','CONFIGURATOR','first','second'),
                    ('layout','REVIEW_LAYOUT','first','second'),
                    ('security','REVIEW_SECURITY','first','second'),
                    ('connection','REVIEW_CONNECTION','first','second')
                    """);
        }
    }

    @AfterAll
    void stop() {
        if (engine != null) engine.close();
    }

    @Test
    void withdrawalWithoutADraftClonesTheDefinitionAndRequiresAnIndependentlyReviewedNewVersion() {
        var app = publish("recover", "approved");
        var other = publish("other", "another");
        var releases = engine.open().releases();
        var isolated = releases.published(other);
        assertThrows(SecurityException.class, () -> studio.run(app, by("layout"), tx -> {
            tx.withdraw(1, null, "Not authorized");
            return null;
        }));
        assertThrows(ConcurrentModificationException.class, () -> studio.run(app, maker, tx -> {
            tx.withdraw(2, null, "Stale");
            return null;
        }));
        var draft = studio.run(app, maker, tx -> {
            tx.withdraw(1, null, "Stop");
            assertNull(tx.published());
            return tx.draft();
        });
        assertEquals("approved", draft.content());
        assertEquals(StudioStore.ALL_AREAS, draft.areas());
        assertEquals(Set.of("maker"), draft.contributors());
        assertTrue(draft.reviews().isEmpty());
        assertThrows(SecurityException.class, () -> studio.run(app, maker, tx -> {
            tx.publish("Premature");
            return null;
        }));
        for (String area : draft.areas()) approve(app, area);
        studio.run(app, maker, tx -> {
            tx.publish("Reviewed");
            return null;
        });
        assertEquals(2, releases.published(app).orElseThrow().definition().number());
        assertEquals(PublicationState.WITHDRAWN, releases.publication(app).versions().get(1));
        assertEquals(isolated, releases.published(other));
    }

    @Test
    void rollbackSerializesWithADuePublicationAndANewRequestWhileAdmittedWorkCanSettle() throws Exception {
        var app = publish("racing", "known good", "faulty");
        var operations = engine.open().operations();
        var admitted = assertInstanceOf(Reservation.Accepted.class, operations.reserveCurrent(submission(app, "orders"), 2));
        var original = schedule(app);
        try (var db = engine.source().getConnection(); var statement = db.createStatement()) {
            statement.execute("update studio_schedule set due_at=now() where application='racing'");
        }
        var worker = new PostgresStudio(engine.source(), Set.of("first", "second"));
        record Waiting(Future<?> activation, Future<Reservation> admission) {}
        try (var pool = Executors.newFixedThreadPool(2)) {
            var waiting = studio.run(app, maker, tx -> {
                assertEquals(2, tx.revision());
                var activation = pool.submit(() -> worker.publishDue(app, "compiler",
                        (candidate, published) -> fail("Cancelled candidate cannot start")));
                var admission = pool.submit(() -> operations.reserveCurrent(submission(app, "customers"), 2));
                awaitBlockedTransactions();
                tx.rollback(1, tx.scheduledAt(), "Recover");
                return new Waiting(activation, admission);
            });
            waiting.activation().get(10, TimeUnit.SECONDS);
            assertInstanceOf(Reservation.NotAdmitted.class, waiting.admission().get(10, TimeUnit.SECONDS));
        }
        assertTrue(operations.settle(admitted.operation().id(), Outcome.COMMITTED));
        var recorded = operations.find(admitted.operation().id()).orElseThrow();
        assertEquals(2, recorded.publicationRevision());
        assertEquals(Outcome.COMMITTED, recorded.outcome());
        studio.run(app, maker, tx -> {
            assertEquals(3, tx.revision());
            assertEquals("known good", tx.published());
            assertNull(tx.scheduledAt());
            assertEquals(original.content(), tx.draft().content());
            assertNotEquals(original.generation(), tx.draft().generation());
            assertTrue(tx.draft().reviews().isEmpty());
            assertEquals(StudioStore.ALL_AREAS, tx.draft().areas());
            assertEquals("scheduleCancelled", tx.history().getFirst().action());
            return null;
        });
        var history = engine.open().releases().history(app, 2);
        assertEquals(2, history.size());
        assertTrue(history.stream().allMatch(e -> e.revision() == 3 && e.changedBy().equals(maker)));
        assertTrue(history.stream().anyMatch(e -> e.version() == 2 && e.state() == PublicationState.WITHDRAWN));
    }

    @Test
    void revokingAndReissuingAReviewGrantCannotReviveItsApprovalOrSchedule() {
        var app = publish("eligibility", "live");
        var original = grantReviewer(app);
        studio.run(app, maker, tx -> {
            tx.replace("candidate", Set.of("LAYOUT"), Set.of("maker"));
            return null;
        });
        studio.run(app, by("delegate"), tx -> {
            tx.review("LAYOUT", "Checked");
            return null;
        });
        studio.run(app, maker, tx -> {
            tx.schedule(Instant.now().plusSeconds(600), "Next", "compiler");
            return null;
        });
        studio.run(app, by("first"), tx -> {
            tx.grant("revoke", "delegate", StudioStore.Role.REVIEW_LAYOUT, original, "Role changed");
            return null;
        });
        assertNotEquals(original, grantReviewer(app));
        studio.run(app, maker, tx -> {
            assertNull(tx.scheduledAt());
            assertTrue(tx.draft().reviews().isEmpty());
            assertEquals("live", tx.published());
            return null;
        });
        assertThrows(SecurityException.class, () -> studio.run(app, maker, tx -> {
            tx.publish("Missing approval");
            return null;
        }));
    }

    private String grantReviewer(ApplicationId app) {
        var role = StudioStore.Role.REVIEW_LAYOUT;
        var pending = studio.run(app, by("first"), tx -> {
            tx.grant("propose", "delegate", role, null, "Cover");
            return tx.grants().stream().filter(g -> g.subject().equals("delegate")).findFirst().orElseThrow();
        });
        return studio.run(app, by("second"), tx -> {
            tx.grant("approveGrant", "delegate", role, pending.grantId(), "Approved");
            return tx.grants().stream().filter(g -> g.subject().equals("delegate")).findFirst().orElseThrow().grantId();
        });
    }

    @Test
    void failedValidationExpiresReviewsAndTheQueueWithoutChangingLiveAccess() {
        var app = publish("validation", "live");
        var draft = schedule(app);
        studio.run(app, maker, tx -> {
            tx.invalidateReviews(draft.generation() + " " + draft.digest(), "Provider changed");
            return null;
        });
        studio.run(app, maker, tx -> {
            assertEquals("live", tx.published());
            assertNull(tx.scheduledAt());
            assertTrue(tx.draft().reviews().isEmpty());
            assertNotEquals(draft.generation(), tx.draft().generation());
            assertEquals("Provider changed", tx.history().getFirst().reason());
            return null;
        });
    }

    private void awaitBlockedTransactions() {
        // The worker must be waiting on Studio's advisory lock and admission on the publication row.
        try (var db = engine.source().getConnection(); var statement = db.createStatement()) {
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
            while (System.nanoTime() < deadline) {
                try (var rows = statement.executeQuery("""
                        select count(*) from pg_stat_activity where datname=current_database()
                        and wait_event_type='Lock' and cardinality(pg_blocking_pids(pid))>0
                        """)) {
                    if (rows.next() && rows.getInt(1) >= 2) return;
                }
                Thread.sleep(15);
            }
            fail("The worker and a new save must both wait for the publication decision");
        } catch (SQLException | InterruptedException failure) {
            throw new AssertionError(failure);
        }
    }

    private ApplicationId publish(String name, String... versions) {
        var app = new ApplicationId(name);
        var releases = engine.open().releases();
        for (String content : versions) {
            int number = releases.add(app, content, maker).number();
            assertTrue(releases.save(releases.publication(app).publish(number), "Release", maker));
        }
        return app;
    }

    private StudioStore.Draft schedule(ApplicationId app) {
        studio.run(app, maker, tx -> {
            tx.replace("queued", Set.of("LAYOUT"), Set.of("maker"));
            return null;
        });
        approve(app, "LAYOUT");
        return studio.run(app, maker, tx -> {
            tx.schedule(Instant.now().plusSeconds(600), "Next", "compiler");
            return tx.draft();
        });
    }

    private void approve(ApplicationId app, String area) {
        studio.run(app, by(area.toLowerCase(java.util.Locale.ROOT)), tx -> {
            tx.review(area, "Checked");
            return null;
        });
    }

    private Submission submission(ApplicationId app, String dataset) {
        return new Submission(app, 2, dataset, UUID.randomUUID(), Digest.of("input"), 1, maker);
    }

    private static RequestContext by(String name) {
        return new RequestContext(new SubjectId(name), CorrelationId.create());
    }
}
