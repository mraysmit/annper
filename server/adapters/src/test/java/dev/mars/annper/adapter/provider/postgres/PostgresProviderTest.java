package dev.mars.annper.adapter.provider.postgres;

import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.BINARY;
import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.BOOLEAN;
import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.DATE;
import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.DECIMAL;
import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.INSTANT;
import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.INT64;
import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.TEXT;
import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.TIME;
import static dev.mars.annper.changes.ChangeSet.Action.DELETE;
import static dev.mars.annper.changes.ChangeSet.Action.INSERT;
import static dev.mars.annper.changes.ChangeSet.Action.UPDATE;
import static dev.mars.annper.changes.Outcome.COMMITTED;
import static dev.mars.annper.changes.Outcome.CONFLICT;
import static dev.mars.annper.changes.Outcome.FAILED;
import static dev.mars.annper.changes.Outcome.REJECTED;
import static dev.mars.annper.changes.Outcome.UNKNOWN;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import com.github.dockerjava.api.model.ExposedPort;
import dev.mars.annper.adapter.provider.postgres.PostgresTable.Column;
import dev.mars.annper.adapter.store.postgres.PostgresEngine;
import dev.mars.annper.changes.BusinessProvider.RowVersion;
import dev.mars.annper.changes.ChangeSet;
import dev.mars.annper.changes.ChangeSet.Binary;
import dev.mars.annper.changes.ChangeSet.Edit;
import dev.mars.annper.changes.OperationStore;
import dev.mars.annper.changes.Reservation;
import dev.mars.annper.changes.Reservation.Accepted;
import dev.mars.annper.changes.Submission;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.RequestContext;
import dev.mars.annper.values.SubjectId;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.postgresql.ds.PGSimpleDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** D1 provider evidence for WDES-005, WDES-011 and WDES-020. No platform tables in the business database. */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@Timeout(60)
class PostgresProviderTest {
    private static final ApplicationId APP = new ApplicationId("trial");
    private static final RequestContext EDITOR = new RequestContext(new SubjectId("editor"), CorrelationId.create());
    private static final String SCOPE = "sample-write";
    private static final PostgresTable TABLE = new PostgresTable("public", "sample", Map.of(
            "name", new Column("label", TEXT), "quantity", new Column("quantity", INT64),
            "amount", new Column("amount", DECIMAL), "enabled", new Column("enabled", BOOLEAN),
            "date", new Column("business_date", DATE), "time", new Column("local_time", TIME),
            "when", new Column("event_time", INSTANT), "bytes", new Column("payload", BINARY)));

    private final String password = UUID.randomUUID().toString();
    private final PostgreSQLContainer business = new PostgreSQLContainer(
            System.getProperty("annper.test.postgres", "postgres:19-alpine"))
            .withDatabaseName("business").withUsername("installer").withPassword(UUID.randomUUID().toString());
    private PostgresEngine platform;
    private OperationStore operations;
    private PostgresProvider provider;

    @BeforeAll
    void initialize() throws Exception {
        platform = new PostgresEngine();
        var stores = platform.open();
        operations = stores.operations();
        stores.releases().add(APP, "test definition", EDITOR);
        assertTrue(stores.releases().save(stores.releases().publication(APP).publish(1), "test", EDITOR));

        business.start();
        var owner = installer();
        Flyway.configure().dataSource(owner).locations("classpath:db/business").load().migrate();
        try (var connection = owner.getConnection(); var statement = connection.createStatement();
                var fixture = getClass().getResourceAsStream("/provider/business.sql")) {
            statement.execute("create role app_writer login password '" + password + "'");
            statement.execute(new String(fixture.readAllBytes(), StandardCharsets.UTF_8));
        }
        provider = new PostgresProvider(source(), APP, SCOPE, TABLE);
    }

    @AfterAll
    void close() {
        try {
            business.stop();
        } finally {
            if (platform != null) platform.close();
        }
    }

    @Test
    void roundTripsTypesAndGeneratesAuditedKeysWithoutChangingOmittedFields() {
        var values = Map.<String, Object>of("name", "O'Brien, 上海 🛠 '; drop table sample; --",
                "amount", new BigDecimal("123456789012345.6789"), "quantity", 9007199254740993L,
                "date", LocalDate.of(2024, 2, 29), "time", LocalTime.parse("23:59:59.999999"),
                "when", Instant.parse("2026-12-23T16:00:00.000001Z"), "enabled", false,
                "bytes", new Binary("00ff1234"));
        var key = save(insert(values));
        assertTrue(key.id() > 0);
        assertEquals(1, key.version());
        var row = provider.read("east", key.id()).orElseThrow();
        assertEquals(values, row.fields());
        assertEquals(EDITOR.subject().value(), row.updatedBy());
        assertNotNull(row.updatedAt());
        var fields = new HashMap<String, Object>();
        fields.put("name", "");
        fields.put("quantity", null);
        fields.put("amount", new BigDecimal("0.0000"));
        assertEquals(new RowVersion(key.id(), 2), save(new Edit(UPDATE, key.id(), 1, fields)));
        var expected = new HashMap<>(values);
        expected.putAll(fields);
        assertEquals(expected, provider.read("east", key.id()).orElseThrow().fields());
    }

    @Test
    void rejectsLossyPrecisionUnknownColumnsAndManagedFields() {
        for (var fields : List.<Map<String, Object>>of(Map.of("amount", new BigDecimal("0.00001")),
                Map.of("when", Instant.parse("2026-01-01T00:00:00.000000001Z")),
                Map.of("amount", "1.20"), Map.of("partition_id", "west"), Map.of("version", 42L),
                Map.of("name) values ('x'); --", "x"))) {
            var changes = batch(insert(fields));
            var accepted = reserve(changes);
            assertEquals(REJECTED, provider.apply(accepted, changes).outcome());
            assertTrue(provider.receipt(accepted.operation()).isEmpty());
        }
        assertThrows(IllegalArgumentException.class, () -> new PostgresTable("public", "sample;--", Map.of()));
        assertThrows(IllegalArgumentException.class, () -> new PostgresTable("public", "sample",
                Map.of("alias", new Column("updated_by", TEXT))));
    }

    @Test
    void twoEditorsWithTheSameVersionHaveOneWinner() throws Exception {
        long id = save(insert(Map.of())).id();
        var edits = List.of(batch(update(id, "one")), batch(update(id, "two")));
        var barrier = new CyclicBarrier(2);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var attempts = edits.stream().map(changes -> pool.submit(() -> {
                var editor = new RequestContext(new SubjectId(changes.edits().getFirst().fields().get("name").toString()),
                        CorrelationId.create());
                var accepted = assertInstanceOf(Accepted.class, operations.reserve(
                        new Submission(APP, 1, SCOPE, UUID.randomUUID(), changes, editor)));
                barrier.await(10, TimeUnit.SECONDS);
                return provider.apply(accepted, changes).outcome();
            })).toList();
            assertEquals(List.of(COMMITTED, CONFLICT), List.of(attempts.get(0).get(), attempts.get(1).get())
                    .stream().sorted().toList());
        }
        var row = provider.read("east", id).orElseThrow();
        assertEquals(2, row.key().version());
        assertTrue(List.of("one", "two").contains(row.fields().get("name")));
        assertEquals(row.updatedBy(), row.fields().get("name"));
    }

    @Test
    void refusesWrongPartitionAndStaleOrMissingDeletes() {
        long id = save(insert(Map.of())).id();
        assertTrue(provider.read("west", id).isEmpty());
        var outside = new ChangeSet("west", List.of(update(id, "unauthorized")));
        assertEquals(CONFLICT, provider.apply(reserve(outside), outside).outcome());
        var stale = batch(new Edit(DELETE, id, 2, Map.of()));
        assertEquals(CONFLICT, provider.apply(reserve(stale), stale).outcome());
        var delete = new Edit(DELETE, id, 1, Map.of());
        assertEquals(new RowVersion(id, 2), save(delete));
        assertTrue(provider.read("east", id).isEmpty());
        assertEquals(CONFLICT, provider.apply(reserve(stale), stale).outcome());
    }

    @Test
    void failingSecondRowRollsBackTheFirstRowAndReceipt() {
        long id = save(insert(Map.of())).id();
        var before = provider.read("east", id);
        var invalid = batch(update(id, "new"), insert(Map.of("amount", new BigDecimal("-1"))));
        var accepted = reserve(invalid);
        assertEquals(REJECTED, provider.apply(accepted, invalid).outcome());
        assertEquals(before, provider.read("east", id));
        assertTrue(provider.receipt(accepted.operation()).isEmpty());
        var missing = batch(update(id, "new"), update(Long.MAX_VALUE, "missing"));
        assertEquals(CONFLICT, provider.apply(reserve(missing), missing).outcome());
        assertEquals(before, provider.read("east", id));
    }

    @Test
    void businessRoleCannotRewriteReceiptsOrSeeThePlatformStore() throws SQLException {
        assertEquals(1, count("""
                select count(*) where current_user = 'app_writer' and current_database() = 'business'
                and to_regclass('public.operation') is null
                and not has_table_privilege(current_user, 'annper_evidence.receipt', 'UPDATE, DELETE, TRUNCATE')
                and not has_table_privilege(current_user, 'annper_evidence.changed_row', 'UPDATE, DELETE, TRUNCATE')
                """));
        try (var connection = platform.source().getConnection(); var query = connection.createStatement();
                var row = query.executeQuery("select to_regnamespace('annper_evidence') is null")) {
            assertTrue(row.next() && row.getBoolean(1));
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void cancellationAndTimeoutReleaseLocksAndRollbackEarlierChanges(boolean cancel) throws Exception {
        long first = save(insert(Map.of())).id();
        long blocked = save(insert(Map.of())).id();
        var changes = batch(update(first, "pending"), update(blocked, "blocked"));
        var accepted = reserve(changes);
        var client = source();
        String session = "waiting-" + UUID.randomUUID();
        client.setApplicationName(session);
        client.setOptions(cancel ? "-c statement_timeout=10000" : "-c statement_timeout=500");
        var writer = new PostgresProvider(client, APP, SCOPE, TABLE);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor(); var lock = source().getConnection();
                var statement = lock.prepareStatement("select id from sample where id = ? for update")) {
            lock.setAutoCommit(false);
            statement.setLong(1, blocked);
            try (var row = statement.executeQuery()) {
                assertTrue(row.next());
            }
            var write = pool.submit(() -> writer.apply(accepted, changes));
            if (cancel) {
                for (int attempt = 0; ; attempt++) {
                    if (count("""
                            select coalesce((select pg_cancel_backend(pid)::int from pg_stat_activity
                                where application_name = ? and wait_event_type = 'Lock'), 0)
                            """, session) == 1) break;
                    if (attempt == 50 || write.isDone()) fail("Writer never waited for the row lock");
                    Thread.sleep(50);
                }
            }
            assertEquals(FAILED, write.get(5, TimeUnit.SECONDS).outcome());
            lock.rollback();
        }
        assertTrue(provider.receipt(accepted.operation()).isEmpty());
        assertEquals(1, provider.read("east", first).orElseThrow().key().version());
        assertEquals(1, provider.read("east", blocked).orElseThrow().key().version());
        assertEquals(0, count("select count(*) from pg_stat_activity where application_name = ?", session));
    }

    @Test
    void rollsBackWhenOneUpdateMatchesTwoRows() throws SQLException {
        var broken = new PostgresTable("public", "ambiguous", Map.of("name", new Column("label", TEXT)));
        var target = new PostgresProvider(source(), APP, SCOPE, broken);
        var changes = batch(update(1, "new"));
        var accepted = reserve(changes);
        assertEquals(FAILED, target.apply(accepted, changes).outcome());
        assertTrue(target.receipt(accepted.operation()).isEmpty());
        assertEquals(2, count("select count(*) from ambiguous where version = 1 and label = 'unchanged'"));
    }

    @Test
    void concurrentDispatchOfTheSameReservationProducesOneOrderedReceipt() throws Exception {
        String name = UUID.randomUUID().toString();
        var changes = batch(insert(Map.of("name", name)), insert(Map.of("name", "second")));
        var accepted = reserve(changes);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var first = pool.submit(() -> provider.apply(accepted, changes));
            var second = pool.submit(() -> provider.apply(accepted, changes));
            var result = first.get();
            assertEquals(COMMITTED, result.outcome());
            assertEquals(result, second.get());
            assertEquals(result, provider.receipt(accepted.operation()).orElseThrow());
            assertEquals(2, result.rows().size());
            assertEquals(name, provider.read("east", result.rows().getFirst().id()).orElseThrow().fields().get("name"));
            assertEquals("second", provider.read("east", result.rows().getLast().id()).orElseThrow().fields().get("name"));
        }
        assertEquals(1, count("select count(*) from sample where label = ?", name));
        assertEquals(REJECTED, provider.apply(accepted, batch(insert(Map.of()))).outcome());
    }

    @Test
    void recoversALostCommitReplyAfterRestartWithoutReplayingTheInsert() throws Exception {
        String name = UUID.randomUUID().toString();
        var changes = batch(insert(Map.of("name", name)));
        var accepted = reserve(changes);
        var operation = accepted.operation();
        try (var relay = new DropCommitReply(business.getHost(), port())) {
            var client = source();
            client.setServerNames(new String[]{"127.0.0.1"});
            client.setPortNumbers(new int[]{relay.port()});
            client.setSslMode("disable");
            client.setGssEncMode("disable");
            var interrupted = new PostgresProvider(client, APP, SCOPE, TABLE);
            var result = interrupted.apply(accepted, changes);
            relay.verifyDropped();
            assertEquals(UNKNOWN, result.outcome());
            assertTrue(result.rows().isEmpty());
            assertTrue(operations.settle(operation.id(), UNKNOWN));
        }

        business.getDockerClient().killContainerCmd(business.getContainerId()).exec();
        business.getDockerClient().startContainerCmd(business.getContainerId()).exec();
        awaitRestart();
        provider = new PostgresProvider(source(), APP, SCOPE, TABLE);
        operations = platform.open().operations();
        var found = operations.find(EDITOR.subject(), APP, SCOPE, operation.submission().key()).orElseThrow();
        assertEquals(UNKNOWN, found.outcome());
        var proof = provider.receipt(found).orElseThrow();
        assertEquals(COMMITTED, proof.outcome());
        assertEquals(proof, provider.receipt(found).orElseThrow());
        assertTrue(operations.settle(found.id(), proof.outcome()));
        var repeated = assertInstanceOf(Reservation.Repeated.class, operations.reserve(operation.submission()));
        assertEquals(COMMITTED, repeated.earlier().outcome());
        assertEquals(operation.id(), repeated.earlier().id());
        assertEquals(name, provider.read("east", proof.rows().getFirst().id()).orElseThrow().fields().get("name"));
        assertEquals(1, count("select count(*) from sample where label = ?", name));
        assertEquals(1, count("select count(*) from annper_evidence.receipt where operation_id = ?", operation.id()));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "delete from annper_evidence.changed_row where operation_id = ?",
            "delete from annper_evidence.changed_row where operation_id = ? and ordinal = 1",
            "update annper_evidence.changed_row set ordinal = 2 where operation_id = ? and ordinal = 1",
            "update annper_evidence.changed_row set row_id = 0 where operation_id = ? and ordinal = 0",
            "update annper_evidence.changed_row set row_version = -1 where operation_id = ? and ordinal = 1",
            "update annper_evidence.receipt set row_count = 1 where operation_id = ?"
    })
    void damagedReceiptCannotProveCommitOrPermitReplay(String damage) throws SQLException {
        String name = UUID.randomUUID().toString();
        var changes = batch(insert(Map.of("name", name)), insert(Map.of("name", name)));
        var accepted = reserve(changes);
        var operation = accepted.operation();
        var written = provider.apply(accepted, changes);
        assertEquals(COMMITTED, written.outcome());
        assertEquals(written, provider.receipt(operation).orElseThrow());

        // Only the fixture owner can simulate missing or damaged recovery evidence.
        try (var connection = installer().getConnection(); var statement = connection.prepareStatement(damage)) {
            statement.setObject(1, operation.id());
            assertTrue(statement.executeUpdate() > 0);
        }
        assertTrue(provider.receipt(operation).isEmpty());
        var duplicate = provider.apply(accepted, changes);
        assertEquals(UNKNOWN, duplicate.outcome());
        assertTrue(duplicate.rows().isEmpty());
        assertEquals(2, count("select count(*) from sample where label = ?", name));
    }

    @Test
    void statusAndDuplicateDispatchRejectAConsistentlyShortenedReceipt() throws SQLException {
        String name = UUID.randomUUID().toString();
        var changes = batch(insert(Map.of("name", name)), insert(Map.of("name", name)));
        var accepted = reserve(changes);
        assertEquals(COMMITTED, provider.apply(accepted, changes).outcome());
        try (var connection = installer().getConnection()) {
            for (String sql : List.of("delete from annper_evidence.changed_row where operation_id = ? and ordinal = 1",
                    "update annper_evidence.receipt set row_count = 1 where operation_id = ?")) {
                try (var statement = connection.prepareStatement(sql)) {
                    statement.setObject(1, accepted.operation().id());
                    assertEquals(1, statement.executeUpdate());
                }
            }
        }
        assertTrue(operations.settle(accepted.operation().id(), UNKNOWN));
        var reloaded = platform.open().operations().find(accepted.operation().id()).orElseThrow();
        assertEquals(2, reloaded.submission().expectedRows());
        assertTrue(provider.receipt(reloaded).isEmpty(), "A shortened receipt cannot prove the entire batch");
        assertEquals(UNKNOWN, provider.apply(accepted, changes).outcome());
        assertEquals(2, count("select count(*) from sample where label = ?", name));
    }

    @Test
    void aMismatchedReservationNeverReachesTheBusinessTable() throws SQLException {
        String name = UUID.randomUUID().toString();
        var changes = batch(insert(Map.of("name", name)));
        var inconsistent = new Submission(APP, 1, SCOPE, UUID.randomUUID(), changes.digest(1), 2, EDITOR);
        var accepted = assertInstanceOf(Accepted.class, operations.reserve(inconsistent));
        assertEquals(REJECTED, provider.apply(accepted, changes).outcome());
        assertEquals(0, count("select count(*) from sample where label = ?", name));
        assertEquals(0, count("select count(*) from annper_evidence.receipt where operation_id = ?", accepted.operation().id()));
    }

    @Test
    void aLegacyOperationDoesNotTakeItsExpectedCountFromTheReceipt() throws SQLException {
        var changes = batch(insert(Map.of()));
        var accepted = reserve(changes);
        assertEquals(COMMITTED, provider.apply(accepted, changes).outcome());
        var id = accepted.operation().id();
        try (var connection = platform.source().getConnection();
                var statement = connection.prepareStatement("update operation set expected_rows = null where id = ?")) {
            statement.setObject(1, id);
            assertEquals(1, statement.executeUpdate());
        }
        var legacy = operations.find(id).orElseThrow();
        assertTrue(provider.receipt(legacy).isEmpty());
        assertEquals(new Reservation.Repeated(legacy), operations.reserve(accepted.operation().submission()));
        assertEquals(REJECTED, provider.apply(new Accepted(legacy), changes).outcome());
    }

    private RowVersion save(Edit edit) {
        var changes = batch(edit);
        var saved = provider.apply(reserve(changes), changes);
        assertEquals(COMMITTED, saved.outcome());
        return saved.rows().getFirst();
    }

    private Accepted reserve(ChangeSet changes) {
        var submission = new Submission(APP, 1, SCOPE, UUID.randomUUID(), changes, EDITOR);
        return assertInstanceOf(Accepted.class, operations.reserve(submission));
    }

    private static ChangeSet batch(Edit... edits) {
        return new ChangeSet("east", List.of(edits));
    }

    private static Edit insert(Map<String, Object> fields) {
        return new Edit(INSERT, 0, 0, fields);
    }

    private static Edit update(long id, String name) {
        return new Edit(UPDATE, id, 1, Map.of("name", name));
    }

    private int count(String sql, Object... parameters) throws SQLException {
        try (var connection = source().getConnection(); var statement = connection.prepareStatement(sql)) {
            for (int i = 0; i < parameters.length; i++) statement.setObject(i + 1, parameters[i]);
            try (var rows = statement.executeQuery()) {
                assertTrue(rows.next());
                return rows.getInt(1);
            }
        }
    }

    private int port() {
        var ports = business.getCurrentContainerInfo().getNetworkSettings().getPorts().getBindings();
        return Integer.parseInt(ports.get(new ExposedPort(5432))[0].getHostPortSpec());
    }

    private PGSimpleDataSource installer() {
        var owner = source();
        owner.setUser(business.getUsername());
        owner.setPassword(business.getPassword());
        return owner;
    }

    private PGSimpleDataSource source() {
        var source = new PGSimpleDataSource();
        source.setServerNames(new String[]{business.getHost()});
        source.setPortNumbers(new int[]{port()});
        source.setDatabaseName(business.getDatabaseName());
        source.setUser("app_writer");
        source.setPassword(password);
        source.setSocketTimeout(20);
        return source;
    }

    private void awaitRestart() throws InterruptedException {
        for (int attempt = 0; attempt < 300; attempt++) {
            try (var connection = source().getConnection()) {
                if (connection.isValid(1)) return;
            } catch (SQLException | RuntimeException restarting) {
                // Docker may take a moment to publish the replacement port.
            }
            Thread.sleep(100);
        }
        fail("PostgreSQL did not restart");
    }
}
