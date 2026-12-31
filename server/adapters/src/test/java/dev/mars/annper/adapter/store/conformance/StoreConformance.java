package dev.mars.annper.adapter.store.conformance;

import static dev.mars.annper.release.PublicationState.APPROVED;
import static dev.mars.annper.release.PublicationState.PUBLISHED;
import static dev.mars.annper.release.PublicationState.SUPERSEDED;
import static dev.mars.annper.release.PublicationState.WITHDRAWN;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dev.mars.annper.changes.Outcome;
import dev.mars.annper.changes.Reservation;
import dev.mars.annper.changes.Reservation.Accepted;
import dev.mars.annper.changes.Reservation.KeyReused;
import dev.mars.annper.changes.Reservation.NotAdmitted;
import dev.mars.annper.changes.Reservation.Repeated;
import dev.mars.annper.changes.Submission;
import dev.mars.annper.jobs.Claim;
import dev.mars.annper.jobs.Job;
import dev.mars.annper.jobs.JobRequest;
import dev.mars.annper.jobs.JobState;
import dev.mars.annper.jobs.Lease;
import dev.mars.annper.release.ReleaseEvent;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.RequestContext;
import dev.mars.annper.values.StoreUnavailable;
import dev.mars.annper.values.SubjectId;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.Timeout;

/**
 * What the core relies on, checked against a real server. An engine that fails a test here cannot hold the platform's
 * data. Each test uses an application of its own.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@Timeout(60)
public abstract class StoreConformance {

    private static final Duration LEASE = Duration.ofMinutes(1);
    private static final Duration SHORT_LEASE = Duration.ofMillis(100);
    private static final int ROUNDS = 25;

    private final RequestContext author = new RequestContext(new SubjectId("author"), CorrelationId.create());
    private final UUID worker = UUID.randomUUID();
    private Engine engine;
    private Stores stores;
    private int applications;

    protected abstract Engine start();

    @BeforeAll
    void startEngine() {
        engine = start();
        stores = engine.open();
    }

    @AfterAll
    void stopEngine() {
        if (engine != null) engine.close();
    }

    @Test
    void sessionRevocationTakesEffectAcrossConnections() {
        var first = stores.sessions();
        var second = engine.open().sessions();
        var key = Digest.of(UUID.randomUUID().toString());
        var subject = Digest.of("one");
        first.create(key, "opaque-state", Duration.ofMinutes(1), Duration.ofHours(1));
        assertEquals(Optional.of("opaque-state"), second.lookup(key));
        assertFalse(second.renew(key, subject));
        assertTrue(first.bind(key, subject));
        assertFalse(second.renew(key, Digest.of("other")));
        assertTrue(second.renew(key, subject));
        assertThrows(IllegalStateException.class,
                () -> second.create(key, "replacement", Duration.ofMinutes(1), Duration.ofHours(1)));
        assertEquals(Optional.of("opaque-state"), first.lookup(key));
        second.revoke(key);
        assertTrue(first.lookup(key).isEmpty());
        assertFalse(first.renew(key, subject));
        first.revoke(key);
        assertTrue(second.lookup(key).isEmpty());
    }

    @Test
    void backgroundChecksCannotKeepAnIdleSessionAlive() throws InterruptedException {
        var sessions = stores.sessions();
        var key = Digest.of(UUID.randomUUID().toString());
        var subject = Digest.of("one");
        sessions.create(key, "idle", Duration.ofMillis(600), Duration.ofHours(1));
        assertTrue(sessions.bind(key, subject));
        long start = System.nanoTime();
        while (sessions.lookup(key).isPresent() && sessions.belongsTo(key, subject)) {
            assertTrue(Duration.ofNanos(System.nanoTime() - start).toSeconds() < 3);
            Thread.sleep(50);
        }
        assertTrue(sessions.lookup(key).isEmpty());
        assertFalse(sessions.belongsTo(key, subject));
        assertFalse(sessions.renew(key, subject));
        assertTrue(sessions.removeExpired() >= 1);
        assertEquals(0, sessions.removeExpired());
    }

    @Test
    void activeSessionsCannotOutliveTheirAbsoluteExpiry() throws InterruptedException {
        var sessions = stores.sessions();
        var key = Digest.of(UUID.randomUUID().toString());
        assertThrows(IllegalArgumentException.class,
                () -> sessions.create(key, "state", Duration.ofSeconds(2), Duration.ofSeconds(1)));
        sessions.create(key, "active", Duration.ofMillis(600), Duration.ofMillis(900));
        var subject = Digest.of("one");
        assertTrue(sessions.bind(key, subject));
        long start = System.nanoTime();
        while (sessions.renew(key, subject)) {
            assertTrue(Duration.ofNanos(System.nanoTime() - start).toSeconds() < 4);
            Thread.sleep(50);
        }
        assertTrue(Duration.ofNanos(System.nanoTime() - start).toMillis() >= 750);
        assertTrue(sessions.lookup(key).isEmpty());
        sessions.removeExpired();
    }

    // Versions and releases

    @Test
    void readsOnlyTheCurrentPublishedDefinitionAndItsRevisionAcrossConnections() {
        var application = newApplication();
        var releases = stores.releases();
        var reader = engine.open().releases();
        assertTrue(reader.published(application).isEmpty());
        var first = releases.add(application, "first", author);
        var second = releases.add(application, "second", author);
        assertTrue(reader.published(application).isEmpty());
        assertTrue(releases.save(releases.publication(application).publish(1), "Initial", author));
        assertEquals(first, reader.published(application).orElseThrow().definition());
        assertTrue(releases.save(releases.publication(application).publish(2), "Replacement", author));
        var changed = reader.published(application).orElseThrow();
        assertEquals(2, changed.revision());
        assertEquals(second, changed.definition());
        assertTrue(releases.save(releases.publication(application).rollBackTo(1), "Rollback", author));
        var restored = reader.published(application).orElseThrow();
        assertEquals(3, restored.revision());
        assertEquals(first, restored.definition());
        assertTrue(reader.published(newApplication()).isEmpty());
    }

    @Test
    void keepsAVersionExactly() {
        var application = newApplication();
        var content = "{\"caption\":\"Größe 尺寸 📏 \\\\ ' \\\" \",\"rows\":\"" + "x".repeat(1_000_000) + "\"}\r\n";

        var added = stores.releases().add(application, content, author);

        assertEquals(1, added.number());
        assertEquals(content, added.content());
        assertEquals(Digest.of(content), added.digest());
        assertEquals(author, added.createdBy());
        assertEquals(Optional.of(added), stores.releases().version(application, 1));
        assertEquals(Optional.empty(), stores.releases().version(application, 2));
        assertEquals(Map.of(1, APPROVED), stores.releases().publication(application).versions());
    }

    @Test
    void numbersVersionsWithoutGapsWhenSeveralAreAddedAtOnce() throws Exception {
        var application = newApplication();
        var numbers = together(8, i -> engine.open().releases().add(application, "content " + i, author).number());
        assertEquals(List.of(1, 2, 3, 4, 5, 6, 7, 8), numbers.stream().sorted().toList());
    }

    @Test
    void anApplicationWithoutVersionsHasNothingPublished() {
        var publication = stores.releases().publication(newApplication());
        assertEquals(0, publication.revision());
        assertEquals(Map.of(), publication.versions());
    }

    @Test
    void releasesAndRollsBackWithAHistory() {
        var application = newApplication();
        addVersions(application, 2);

        assertTrue(stores.releases().save(stores.releases().publication(application).publish(1), "First release", author));
        assertTrue(stores.releases().save(stores.releases().publication(application).publish(2), "New prices", author));
        assertEquals(Map.of(1, SUPERSEDED, 2, PUBLISHED), stores.releases().publication(application).versions());
        assertTrue(stores.releases().save(stores.releases().publication(application).rollBackTo(1), "Wrong prices", author));

        var publication = stores.releases().publication(application);
        assertEquals(3, publication.revision());
        assertEquals(Map.of(1, PUBLISHED, 2, WITHDRAWN), publication.versions());
        var history = stores.releases().history(application, 10);
        assertEquals(List.of("3 2 WITHDRAWN Wrong prices", "3 1 PUBLISHED Wrong prices", "2 2 PUBLISHED New prices",
                "2 1 SUPERSEDED New prices", "1 1 PUBLISHED First release"), history.stream().map(StoreConformance::describe).toList());
        assertEquals(author, history.getFirst().changedBy());
        assertEquals(history.subList(0, 2), stores.releases().history(application, 2));
    }

    @Test
    void refusesAReleaseBasedOnAnOldState() {
        var application = newApplication();
        addVersions(application, 2);
        var old = stores.releases().publication(application);
        assertTrue(stores.releases().save(old.publish(1), "First", author));

        assertFalse(stores.releases().save(old.publish(2), "Second", author));

        assertEquals(Map.of(1, PUBLISHED, 2, APPROVED), stores.releases().publication(application).versions());
        assertEquals(1, stores.releases().history(application, 10).size());
    }

    @Test
    void onlyOneOfTwoWorkersActivatesAVersion() throws Exception {
        var application = newApplication();
        addVersions(application, ROUNDS);
        var workers = List.of(engine.open(), engine.open());
        for (int round = 1; round <= ROUNDS; round++) {
            var version = round;
            var saved = together(2, i -> {
                var releases = workers.get(i).releases();
                var publication = releases.publication(application);
                // The slower worker may already see the version published. It then has nothing to activate.
                return publication.versions().get(version) == APPROVED
                        && releases.save(publication.publish(version), "Due", author);
            });
            assertEquals(1, saved.stream().filter(it -> it).count(), "round " + round);
            assertEquals(Optional.of(version), stores.releases().publication(application).active());
            assertEquals(version, stores.releases().publication(application).revision());
        }
    }

    // Operations

    @Test
    void onlyOneFreshBrowserKeyCanEnterAnUnresolvedScope() throws Exception {
        var app = publishedApplication();
        var operations = stores.operations();
        var attempts = together(4, i -> operations.reserveCurrent(submission(app, UUID.randomUUID(), "save " + i), 1));
        assertEquals(1, attempts.stream().filter(Accepted.class::isInstance).count());
        assertEquals(3, attempts.stream().filter(NotAdmitted.class::isInstance).count());
        var original = operations.recent(author.subject(), app).getFirst();
        assertEquals(new Repeated(original), operations.reserveCurrent(original.submission(), 1));
        assertTrue(operations.settle(original.id(), Outcome.UNKNOWN));
        var next = submission(app, UUID.randomUUID(), "next");
        assertEquals(new NotAdmitted(), operations.reserveCurrent(next, 1));
        assertTrue(operations.settle(original.id(), Outcome.COMMITTED));
        assertInstanceOf(Accepted.class, operations.reserveCurrent(next, 1));
    }

    @Test
    void boundedHistoryKeepsUnresolvedWorkDiscoverableAfterWithdrawal() {
        var app = publishedApplication();
        var operations = stores.operations();
        var original = (Accepted) operations.reserve(submission(app, UUID.randomUUID(), "uncertain"));
        assertTrue(operations.settle(original.operation().id(), Outcome.UNKNOWN));
        for (int i = 0; i < 22; i++) {
            var done = (Accepted) operations.reserve(submission(app, UUID.randomUUID(), "done"));
            assertTrue(operations.settle(done.operation().id(), Outcome.COMMITTED));
        }
        withdraw(app);
        var history = engine.open().operations().recent(author.subject(), app);
        assertEquals(20, history.size());
        assertEquals(original.operation().id(), history.getFirst().id());
        assertTrue(operations.recent(new SubjectId("another"), app).isEmpty());
        assertTrue(operations.recent(author.subject(), newApplication()).isEmpty());
    }

    @Test
    void acceptsOneOfSeveralEqualSubmissions() throws Exception {
        var application = publishedApplication();
        for (int round = 0; round < ROUNDS; round++) {
            var submission = submission(application, UUID.randomUUID(), "input");
            var answers = together(4, _ -> stores.operations().reserve(submission));

            var accepted = answers.stream().filter(Accepted.class::isInstance).map(Accepted.class::cast).toList();
            assertEquals(1, accepted.size(), "round " + round);
            var operation = accepted.getFirst().operation();
            assertEquals(3, answers.stream().filter(new Repeated(operation)::equals).count(), answers::toString);
            assertEquals(submission, operation.submission());
            assertEquals(Outcome.IN_PROGRESS, operation.outcome());
            assertEquals(1, operation.publicationRevision());
        }
    }

    @Test
    void rejectsAKeyThatIsReusedForOtherInput() {
        var application = publishedApplication();
        var key = UUID.randomUUID();
        assertInstanceOf(Accepted.class, stores.operations().reserve(submission(application, key, "input")));
        assertEquals(new KeyReused(), stores.operations().reserve(submission(application, key, "other input")));
    }

    @Test
    void preservesTheExpectedCountAndRefusesConflictingEvidence() {
        var original = submission(publishedApplication(), UUID.randomUUID(), "input");
        var accepted = assertInstanceOf(Accepted.class, stores.operations().reserve(original));
        var different = new Submission(original.application(), original.version(), original.scope(), original.key(),
                original.input(), 2, author);
        assertEquals(new KeyReused(), stores.operations().reserve(different));
        assertEquals(1, stores.operations().find(accepted.operation().id()).orElseThrow().submission().expectedRows());
        var missing = new Submission(original.application(), 1, original.scope(), UUID.randomUUID(), original.input(), null, author);
        assertThrows(IllegalArgumentException.class, () -> stores.operations().reserve(missing));
    }

    @Test
    void aKeyBelongsToItsSubjectApplicationAndScope() {
        var first = submission(publishedApplication(), UUID.randomUUID(), "input");
        var other = new RequestContext(new SubjectId("other"), CorrelationId.create());
        var submissions = List.of(first,
                new Submission(publishedApplication(), 1, first.scope(), first.key(), first.input(), 1, first.by()),
                new Submission(first.application(), 1, "customers:save", first.key(), first.input(), 1, first.by()),
                new Submission(first.application(), 1, first.scope(), first.key(), first.input(), 1, other));
        for (var submission : submissions) assertInstanceOf(Accepted.class, stores.operations().reserve(submission));
    }

    @Test
    void admitsNoOperationUnderAVersionThatIsNotActive() {
        var application = newApplication();
        addVersions(application, 3);
        assertEquals(new NotAdmitted(), reserve(application, 1), "approved but not published");
        assertEquals(new NotAdmitted(), reserve(application, 9), "no such version");
        assertEquals(new NotAdmitted(), reserve(newApplication(), 1), "no such application");

        stores.releases().save(stores.releases().publication(application).publish(1), "First", author);
        stores.releases().save(stores.releases().publication(application).publish(2), "Second", author);
        assertInstanceOf(Accepted.class, reserve(application, 1), "superseded, but open screens may still save");
        assertInstanceOf(Accepted.class, reserve(application, 2));

        stores.releases().save(stores.releases().publication(application).rollBackTo(1), "Failed", author);
        assertEquals(new NotAdmitted(), reserve(application, 2), "withdrawn");
    }

    @Test
    void stillReportsAnOperationAfterItsVersionWasWithdrawn() {
        var submission = submission(publishedApplication(), UUID.randomUUID(), "input");
        var accepted = (Accepted) stores.operations().reserve(submission);
        withdraw(submission.application());
        assertEquals(new Repeated(accepted.operation()), stores.operations().reserve(submission));
    }

    @Test
    void aWithdrawalComesBeforeOrAfterAnOperation() throws Exception {
        for (int round = 0; round < ROUNDS; round++) {
            var application = publishedApplication();
            var answers = together(5, i -> {
                if (i > 0) return reserve(application, 1);
                withdraw(application);
                return reserve(application, 1);
            });
            assertEquals(new NotAdmitted(), answers.getFirst(), "nothing is accepted after the withdrawal");
            for (var answer : answers) {
                if (answer instanceof Accepted(var operation)) assertEquals(1, operation.publicationRevision());
            }
        }
    }

    @Test
    void settlesAnOperationOnce() {
        var application = publishedApplication();
        var id = ((Accepted) reserve(application, 1)).operation().id();

        assertTrue(stores.operations().settle(id, Outcome.UNKNOWN));
        assertTrue(stores.operations().settle(id, Outcome.COMMITTED));
        assertFalse(stores.operations().settle(id, Outcome.FAILED));
        assertFalse(stores.operations().settle(UUID.randomUUID(), Outcome.COMMITTED));
        assertThrows(IllegalArgumentException.class, () -> stores.operations().settle(id, Outcome.IN_PROGRESS));

        var settled = stores.operations().find(id).orElseThrow();
        assertEquals(Outcome.COMMITTED, settled.outcome());
        assertFalse(settled.settledAt().isBefore(settled.acceptedAt()));
    }

    // Jobs

    @Test
    void aJobKeepsTheCorrelationIdOfItsRequest() {
        var request = job(publishedApplication(), "report-a", 1);
        var queued = stores.jobs().enqueue(request).orElseThrow();
        assertEquals(request, queued.request());
        assertEquals(author.correlation(), queued.request().by().correlation());
        assertEquals(JobState.QUEUED, queued.state());
        assertEquals(Optional.of(queued), stores.jobs().find(queued.id()));
    }

    @Test
    void repeatingAJobRequestReturnsTheFirstJob() throws Exception {
        var request = job(publishedApplication(), "report-b", 1);
        var ids = together(4, _ -> stores.jobs().enqueue(request).orElseThrow().id());
        assertEquals(1, Set.copyOf(ids).size());
        var other = new JobRequest(request.type(), request.application(), 1, request.key(), "{\"other\":true}", 1, author);
        assertEquals(Optional.empty(), stores.jobs().enqueue(other));
    }

    @Test
    void givesEachJobToOneWorker() throws Exception {
        var application = publishedApplication();
        var queued = IntStream.range(0, 40).mapToObj(_ -> enqueue(application, "report-c", 1).id()).toList();
        assertEquals(Optional.empty(), stores.jobs().claim(worker, Set.of("some-other-type"), LEASE));

        var claimed = together(4, _ -> {
            var jobs = engine.open().jobs();
            var mine = new ArrayList<UUID>();
            for (var claim = jobs.claim(UUID.randomUUID(), Set.of("report-c"), LEASE); claim.isPresent();
                    claim = jobs.claim(UUID.randomUUID(), Set.of("report-c"), LEASE)) mine.add(claim.get().job().id());
            return mine;
        });

        assertEquals(queued.stream().sorted().toList(), claimed.stream().flatMap(List::stream).sorted().toList());
    }

    @Test
    void runsJobsInTheOrderTheyWereQueued() {
        var application = publishedApplication();
        var queued = IntStream.range(0, 5).mapToObj(_ -> enqueue(application, "report-d", 1).id()).toList();
        assertEquals(queued, IntStream.range(0, 5).mapToObj(_ -> claim("report-d", LEASE).job().id()).toList());
    }

    @Test
    void recordsProgressAndTheEndOfAJob() {
        enqueue(publishedApplication(), "report-e", 1);
        var claim = claim("report-e", LEASE);
        assertTrue(claim.admitted());
        assertEquals(1, claim.job().attempts());

        assertEquals(Lease.HELD, stores.jobs().renew(claim, 40, LEASE));
        assertEquals(40, stores.jobs().find(claim.job().id()).orElseThrow().progress());
        assertThrows(IllegalArgumentException.class, () -> stores.jobs().finish(claim, JobState.RUNNING, null));
        assertTrue(stores.jobs().finish(claim, JobState.FAILED, "row-limit"));

        var ended = stores.jobs().find(claim.job().id()).orElseThrow();
        assertEquals(JobState.FAILED, ended.state());
        assertEquals("row-limit", ended.issue());
        assertFalse(ended.endedAt().isBefore(ended.startedAt()));
        assertFalse(stores.jobs().finish(claim, JobState.SUCCEEDED, null), "a job ends once");
        assertEquals(Lease.LOST, stores.jobs().renew(claim, 50, LEASE));
    }

    @Test
    void cancelsQueuedAndRunningJobs() {
        var application = publishedApplication();
        var running = enqueue(application, "report-f", 1);
        var claim = claim("report-f", LEASE);
        var queued = enqueue(application, "report-f", 1);

        assertTrue(stores.jobs().cancel(queued.id()));
        assertEquals(JobState.CANCELLED, stores.jobs().find(queued.id()).orElseThrow().state());
        assertFalse(stores.jobs().cancel(queued.id()));

        assertTrue(stores.jobs().cancel(running.id()));
        assertEquals(Lease.CANCEL, stores.jobs().renew(claim, 10, LEASE));
        assertTrue(stores.jobs().finish(claim, JobState.CANCELLED, null));
    }

    @Test
    void queuesAJobAgainWhenItsWorkerDisappears() throws Exception {
        var job = enqueue(publishedApplication(), "report-g", 2);
        var lost = claim("report-g", SHORT_LEASE);
        awaitRecovery(job, JobState.QUEUED);

        var again = claim("report-g", SHORT_LEASE);
        assertEquals(2, again.job().attempts());
        assertNotEquals(lost.token(), again.token());
        assertFalse(stores.jobs().finish(lost, JobState.SUCCEEDED, null), "the first worker lost the job");
        awaitRecovery(job, JobState.OUTCOME_UNKNOWN);
    }

    @Test
    void neverRepeatsAJobThatMayRunOnlyOnce() throws Exception {
        var job = enqueue(publishedApplication(), "report-h", 1);
        claim("report-h", SHORT_LEASE);
        awaitRecovery(job, JobState.OUTCOME_UNKNOWN);
        assertEquals(Optional.empty(), stores.jobs().claim(worker, Set.of("report-h"), LEASE));
    }

    @Test
    void doesNotRepeatACancelledJobWhoseWorkerDisappeared() throws Exception {
        var job = enqueue(publishedApplication(), "report-i", 2);
        claim("report-i", SHORT_LEASE);
        stores.jobs().cancel(job.id());
        awaitRecovery(job, JobState.CANCELLED);
    }

    @Test
    void doesNotAdmitAQueuedJobAfterItsVersionWasWithdrawn() {
        var application = publishedApplication();
        enqueue(application, "report-j", 1);
        withdraw(application);
        assertFalse(claim("report-j", LEASE).admitted());
    }

    @Test
    void knowsWhenAWorkerWasLastSeen() {
        stores.jobs().workerSeen(worker);
        var first = stores.jobs().workerLastSeen().orElseThrow();
        assertTrue(Duration.between(first, Instant.now()).abs().compareTo(Duration.ofMinutes(1)) < 0, first::toString);
        stores.jobs().workerSeen(worker);
        assertTrue(stores.jobs().workerLastSeen().orElseThrow().isAfter(first));
    }

    // The database itself

    @Test
    void keepsEverythingWhenTheServerIsKilled() {
        var application = publishedApplication();
        var submission = submission(application, UUID.randomUUID(), "input");
        var accepted = (Accepted) stores.operations().reserve(submission);
        var job = enqueue(application, "report-k", 1);
        var before = stores;

        engine.kill();
        try {
            assertThrows(StoreUnavailable.class, () -> before.operations().reserve(submission));
            assertThrows(StoreUnavailable.class, () -> before.releases().publication(application));
        } finally {
            // The other tests need the server too.
            engine.restart();
            stores = engine.open();
        }

        assertEquals(Optional.of(accepted.operation()),
                stores.operations().find(author.subject(), application, submission.scope(), submission.key()));
        assertEquals(new Repeated(accepted.operation()), stores.operations().reserve(submission));
        assertEquals(Optional.of(1), stores.releases().publication(application).active());
        assertEquals(Optional.of(job), stores.jobs().find(job.id()));
    }

    @Test
    void aBackupRestores() {
        var handle = Digest.of("session-before-backup");
        stores.sessions().create(handle, "private-state", Duration.ofMinutes(5), Duration.ofHours(1));
        var application = publishedApplication();
        var submission = submission(application, UUID.randomUUID(), "input");
        var accepted = (Accepted) stores.operations().reserve(submission);
        var job = enqueue(application, "report-l", 1);

        var restored = engine.restoreBackup();
        assertTrue(restored.sessions().lookup(handle).isEmpty(), "restoring a backup must not restore sign-in");
        assertTrue(stores.sessions().lookup(handle).isPresent());
        stores.sessions().revoke(handle);
        enqueue(application, "report-l", 1);

        assertEquals(stores.releases().publication(application), restored.releases().publication(application));
        assertEquals(stores.releases().history(application, 10), restored.releases().history(application, 10));
        var version = restored.releases().version(application, 1).orElseThrow();
        assertEquals(stores.releases().version(application, 1), Optional.of(version));
        assertEquals(Digest.of(version.content()), version.digest());
        assertEquals(new Repeated(accepted.operation()), restored.operations().reserve(submission));
        assertEquals(2, restored.releases().add(application, "content", author).number());
        assertEquals(job.id(), restored.jobs().claim(worker, Set.of("report-l"), LEASE).orElseThrow().job().id());
        assertEquals(Optional.empty(), restored.jobs().claim(worker, Set.of("report-l"), LEASE), "queued after the backup");
    }

    @Test
    void theSchemaGoesForwardAndBack() {
        var schema = engine.emptyDatabase();
        schema.forward();
        schema.forward();
        assertEquals(Map.of(), schema.open().releases().publication(newApplication()).versions());
        var key = Digest.of("active-during-undo");
        schema.open().sessions().create(key, "active", Duration.ofMinutes(1), Duration.ofHours(1));
        assertThrows(IllegalStateException.class, schema::back);
        schema.open().sessions().revoke(key);

        schema.back();
        assertThrows(IllegalStateException.class, () -> schema.open().releases().publication(newApplication()));

        schema.forward();
        assertEquals(1, schema.open().releases().add(newApplication(), "content", author).number());
        assertThrows(IllegalStateException.class, schema::back, "going back must not destroy data");
        assertEquals(1, schema.open().releases().publication(new ApplicationId("app-" + applications)).versions().size());
    }

    private ApplicationId newApplication() {
        return new ApplicationId("app-" + ++applications);
    }

    private void addVersions(ApplicationId application, int count) {
        for (int i = 1; i <= count; i++) stores.releases().add(application, "content " + i, author);
    }

    private ApplicationId publishedApplication() {
        var application = newApplication();
        addVersions(application, 1);
        assertTrue(stores.releases().save(stores.releases().publication(application).publish(1), "First release", author));
        return application;
    }

    private void withdraw(ApplicationId application) {
        assertTrue(stores.releases().save(stores.releases().publication(application).withdraw(1), "Withdrawn", author));
    }

    private Submission submission(ApplicationId application, UUID key, String input) {
        return new Submission(application, 1, "orders:save", key, Digest.of(input), 1, author);
    }

    private Reservation reserve(ApplicationId application, int version) {
        return stores.operations().reserve(
                new Submission(application, version, "orders:save", UUID.randomUUID(), Digest.of("input"), 1, author));
    }

    private JobRequest job(ApplicationId application, String type, int maxAttempts) {
        return new JobRequest(type, application, 1, UUID.randomUUID(), "{\"region\":\"NW\"}", maxAttempts, author);
    }

    private Job enqueue(ApplicationId application, String type, int maxAttempts) {
        return stores.jobs().enqueue(job(application, type, maxAttempts)).orElseThrow();
    }

    private Claim claim(String type, Duration lease) {
        return stores.jobs().claim(worker, Set.of(type), lease).orElseThrow();
    }

    /** Recovers expired leases until the job has the state. The timeout of the test limits the wait. */
    private void awaitRecovery(Job job, JobState expected) throws InterruptedException {
        while (stores.jobs().recoverExpired() == 0) Thread.sleep(20);
        assertEquals(expected, stores.jobs().find(job.id()).orElseThrow().state());
    }

    private static String describe(ReleaseEvent event) {
        return event.revision() + " " + event.version() + " " + event.state() + " " + event.reason();
    }

    private interface Task<T> {
        T run(int index) throws Exception;
    }

    /** Runs a task on several threads that all start at the same moment. */
    private static <T> List<T> together(int count, Task<T> task) throws Exception {
        var start = new CyclicBarrier(count);
        try (var threads = Executors.newFixedThreadPool(count)) {
            var tasks = IntStream.range(0, count).<Callable<T>>mapToObj(i -> () -> {
                start.await();
                return task.run(i);
            }).toList();
            var results = new ArrayList<T>();
            for (Future<T> result : threads.invokeAll(tasks)) results.add(result.get());
            return results;
        }
    }
}
