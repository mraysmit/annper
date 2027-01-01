package dev.mars.annper.adapter.provider.postgres;

import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.BOOLEAN;
import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.DATE;
import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.DECIMAL;
import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.INT64;
import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.TEXT;
import static dev.mars.annper.changes.ChangeSet.Action.DELETE;
import static dev.mars.annper.changes.ChangeSet.Action.INSERT;
import static dev.mars.annper.changes.ChangeSet.Action.UPDATE;
import static dev.mars.annper.changes.Outcome.COMMITTED;
import static dev.mars.annper.changes.Outcome.CONFLICT;
import static dev.mars.annper.changes.Outcome.REJECTED;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dev.mars.annper.adapter.provider.postgres.PostgresTable.Column;
import dev.mars.annper.adapter.store.postgres.PostgresEngine;
import dev.mars.annper.changes.BusinessProvider.Result;
import dev.mars.annper.changes.BusinessProvider.RowVersion;
import dev.mars.annper.changes.ChangeSet;
import dev.mars.annper.changes.ChangeSet.Edit;
import dev.mars.annper.changes.OperationStore;
import dev.mars.annper.changes.Reservation.Accepted;
import dev.mars.annper.changes.Submission;
import dev.mars.annper.query.HubQueries.Filter;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.RequestContext;
import dev.mars.annper.values.SubjectId;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.postgresql.ds.PGSimpleDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** D-010 checks on disposable objects. Each role connects with its own database credentials. */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class OperationsHubTest {
    private static final ApplicationId APP = new ApplicationId("ops");
    private static final PostgresTable ORDERS = new PostgresTable("ops", "orders", Map.of(
            "customer", new Column("customer", INT64), "product", new Column("product", INT64),
            "orderDate", new Column("order_date", DATE), "amount", new Column("amount", DECIMAL),
            "status", new Column("status", TEXT), "owner", new Column("owner", TEXT)));
    private static final PostgresTable CUSTOMERS = new PostgresTable("ops", "customer", Map.of(
            "name", new Column("name", TEXT), "segment", new Column("segment", TEXT),
            "email", new Column("email", TEXT), "phone", new Column("phone", TEXT),
            "creditLimit", new Column("credit_limit", DECIMAL), "active", new Column("active", BOOLEAN),
            "accountManager", new Column("account_manager", INT64), "notes", new Column("notes", TEXT)));

    private final PostgreSQLContainer business = new PostgreSQLContainer(
            System.getProperty("annper.test.postgres", "postgres:19-alpine"))
            .withDatabaseName("ops").withUsername("installer").withPassword(UUID.randomUUID().toString());
    private PostgresEngine platform;
    private OperationStore operations;
    private PGSimpleDataSource editor, observer, visitor, worker;

    @BeforeAll
    void initialize() throws Exception {
        platform = new PostgresEngine();
        var stores = platform.open();
        operations = stores.operations();
        var author = context("maker");
        stores.releases().add(APP, "ops-b3.1", author);
        assertTrue(stores.releases().save(stores.releases().publication(APP).publish(1), "fixture", author));
        business.start();
        var installer = source(business.getUsername(), business.getPassword());
        Flyway.configure().dataSource(installer).locations("classpath:db/business").load().migrate();
        try (var connection = installer.getConnection(); var sql = connection.createStatement();
                var fixture = getClass().getResourceAsStream("/provider/operations_hub.sql")) {
            editor = login(sql, "eu_editor");
            observer = login(sql, "eu_reader");
            visitor = login(sql, "uk_reader");
            worker = login(sql, "ops_worker");
            sql.execute(new String(fixture.readAllBytes(), StandardCharsets.UTF_8));
        }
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
    void workerCanVerifyReceiptsWithoutReadingOrChangingBusinessRows() throws SQLException {
        var hub = new PostgresHub(Map.of("ops_worker", worker));
        hub.verify();
        var receipt = hub.target("orders");
        var changes = new ChangeSet("EU", List.of(new Edit(INSERT, 0, 0, Map.of("customer", 41L, "product", 2L,
                "amount", BigDecimal.TEN, "orderDate", LocalDate.of(2026, 11, 7), "owner", "Test"))));
        var submission = new Submission(APP, 1, "orders", UUID.randomUUID(), changes, context("worker-check"));
        var accepted = assertInstanceOf(Accepted.class, operations.reserve(submission));
        assertThrows(SecurityException.class, () -> receipt.read("EU", 52));
        assertThrows(SecurityException.class, () -> receipt.apply(accepted, changes));
        assertTrue(receipt.receipt(accepted.operation()).isEmpty());
        var host = new PostgresHub(Map.of("eu_editor", editor, "eu_reader", observer, "uk_reader", visitor));
        var result = host.target("orders").apply(accepted, changes);
        assertEquals(COMMITTED, result.outcome());
        assertEquals(result, receipt.receipt(accepted.operation()).orElseThrow());
        var key = result.rows().getFirst();
        assertEquals(COMMITTED, save(ORDERS, "east", "EU", new Edit(DELETE, key.id(), 1, Map.of())).outcome());
        denied(worker, "select * from ops.orders_view");
        denied(worker, "select * from ops.customers_query()");
        denied(worker, "update ops.orders set owner='invalid'");
        denied(worker, "insert into annper_evidence.receipt default values");
        denied(worker, "update annper_evidence.changed_row set row_version=1");
        denied(worker, "delete from annper_evidence.receipt");
        denied(editor, "update ops.orders set partition_id='EU'");
        denied(editor, "update annper_evidence.receipt set row_count=1");
        assertThrows(IllegalArgumentException.class, () -> new PostgresHub(Map.of("ops_worker", worker, "eu_editor", editor)));
    }

    @Test
    void bothProcessesRefuseExcessAuthorityMissingGrantsOrInactiveRowSecurity() throws SQLException {
        var host = new PostgresHub(Map.of("eu_editor",editor,"eu_reader",observer,"uk_reader",visitor));
        var recovery = new PostgresHub(Map.of("ops_worker", worker));
        var installer = source(business.getUsername(), business.getPassword());
        try (var connection = installer.getConnection(); var sql = connection.createStatement()) {
            for (var change : List.of(
                    List.of("grant update(owner) on ops.orders to eu_reader", "revoke update(owner) on ops.orders from eu_reader"),
                    List.of("grant select(credit_limit) on ops.customer to uk_reader", "revoke select(credit_limit) on ops.customer from uk_reader"),
                    List.of("grant delete on ops.customer to eu_editor", "revoke delete on ops.customer from eu_editor"),
                    List.of("grant update(id) on ops.orders to eu_editor", "revoke update(id) on ops.orders from eu_editor"),
                    List.of("grant insert on annper_evidence.changed_row to ops_worker", "revoke insert on annper_evidence.changed_row from ops_worker"),
                    List.of("revoke select on annper_evidence.receipt from ops_worker", "grant select on annper_evidence.receipt to ops_worker"),
                    List.of("grant update(row_count) on annper_evidence.receipt to public", "revoke update(row_count) on annper_evidence.receipt from public"),
                    List.of("alter role eu_editor bypassrls", "alter role eu_editor nobypassrls"),
                    List.of("grant eu_editor to ops_worker", "revoke eu_editor from ops_worker"),
                    List.of("alter table ops.orders disable row level security", "alter table ops.orders enable row level security"))) {
                sql.execute(change.getFirst());
                try {
                    assertThrows(IllegalStateException.class, host::verify, change.getFirst());
                    assertThrows(IllegalStateException.class, recovery::verify, change.getFirst());
                } finally {
                    sql.execute(change.getLast());
                }
            }
        }
        host.verify();
        recovery.verify();
    }

    @Test
    void searchesOnlyScopedCustomerNamesAndOrderIdsBeforePaging() {
        var hub = new PostgresHub(Map.of("eu_reader", observer, "uk_reader", visitor));
        var name = new Filter(0, null, null, "aRCHive MiLL", null, null, null, false);
        var id = new Filter(0, null, null, "o52", null, null, null, false);
        for (var filter : List.of(name, id)) {
            assertEquals(List.of("O52"), hub.read("orders", "EU", false, filter).stream()
                    .map(row -> row.get("id")).toList());
            assertTrue(hub.read("orders", "UK", false, filter).isEmpty());
        }
        var scoped = new Filter(0, null, "Draft", "archive", null, null, null, false);
        assertTrue(hub.read("orders", "EU", false, scoped).isEmpty());
    }

    @Test
    void inventoryRequiresExplicitConfigurationAndLimitedDatabaseGrants() throws Exception {
        var installer = source(business.getUsername(), business.getPassword());
        var sources = Map.<String, javax.sql.DataSource>of("eu_editor",editor,"eu_reader",observer,"uk_reader",visitor);
        var standard = new PostgresHub(sources);
        var byProduct = new Filter(0,null,null,null,null,null,null,false,1L);
        var stock = new PostgresHub(sources, true);
        try (var connection = installer.getConnection(); var sql = connection.createStatement();
                var fixture = getClass().getResourceAsStream("/provider/inventory.sql")) {
            sql.execute(new String(fixture.readAllBytes(), StandardCharsets.UTF_8));
            standard.verify();
            assertThrows(SecurityException.class, () -> standard.target("inventory"));
            assertThrows(SecurityException.class, () -> standard.read("inventory","EU",true,byProduct));
            stock.verify();
            try (var extra = getClass().getResourceAsStream("/provider/extended.sql")) {
                sql.execute(new String(extra.readAllBytes(), StandardCharsets.UTF_8));
            }
            var extended = new PostgresHub(sources, false, true);
            extended.verify();
            new PostgresHub(Map.of("ops_worker", worker), false, true).verify();
            var all = new Filter(0,null,null,null,null,null,null,false);
            assertThrows(SecurityException.class, () -> stock.read("regions","EU",false,all));
            assertThrows(SecurityException.class, () -> stock.target("associations"));
            assertEquals(4,extended.read("regions","EU",false,all).size());
            assertEquals(2,extended.read("regions","UK",false,all).size());
            assertEquals("700.50",extended.read("sales","UK",false,all).getFirst().get("actual"));
            var customer = new Filter(0,null,null,null,null,41L,null,false);
            assertTrue(extended.read("associations","UK",false,customer).isEmpty());
            assertEquals("A41.1",extended.read("associations","EU",true,customer).getFirst().get("id"));
            denied(editor,"update ops.customer_product set customer=42");
            denied(visitor,"update ops.customer_product set linked=false");
            denied(editor,"update ops.region_node set name='changed'");
            assertThrows(SecurityException.class, () -> stock.read("inventory","EU",true,
                    new Filter(0,null,null,null,null,null,null,false)));
            assertEquals(List.of("I71","I72"), stock.read("inventory","EU",false,byProduct).stream()
                    .map(row -> row.get("id")).toList());
            assertEquals("I74", stock.read("inventory","UK",false,byProduct).getFirst().get("id"));
            assertEquals("0",scalar(editor,"select count(*) from ops.stock where region='UK'"));
            denied(observer,"select * from ops.stock");
            denied(visitor,"update ops.stock set available=0");
            denied(editor,"update ops.stock set reserved=0");
            denied(editor,"delete from ops.stock");
            sql.execute("grant update(reorder_at) on ops.stock to eu_editor");
            try {
                assertThrows(IllegalStateException.class, stock::verify);
            } finally {
                sql.execute("revoke update(reorder_at) on ops.stock from eu_editor");
            }
            stock.verify();
        }
    }

    @Test
    void regionAndProjectionApplyBeforeTheFirstPage() throws SQLException {
        String orders = "select string_agg('O'||id, ',' order by id) from ops.orders_view where id < 100";
        assertEquals("O51,O52", scalar(observer, orders));
        assertEquals("O53", scalar(visitor, orders));
        String customers = "select string_agg('C'||(c->>'id'), ',' order by c->>'id') from ops.customers_query() c";
        assertEquals("C41,C43", scalar(observer, customers));
        assertEquals("C42", scalar(visitor, customers));
        assertEquals("0", scalar(editor, "select count(*) from ops.orders_view where region = 'UK'"));
        assertTrue(provider(ORDERS).read("UK", 53).isEmpty());
        assertEquals(CONFLICT, save(ORDERS, "east", "UK", new Edit(UPDATE, 53, 2, Map.of("owner", "other"))).outcome());
        assertEquals("Stores", scalar(visitor, "select owner from ops.orders_view where id = 53"));
        for (var reader : List.of(observer, visitor)) {
            assertEquals("0", scalar(reader, "select count(*) from ops.customers_query() c where c ? 'credit_limit'"));
            denied(reader, "select credit_limit from ops.customer");
            denied(reader, "update ops.orders set amount = 1 where id = 51");
        }
        assertEquals("6000.00", scalar(editor, "select c->>'credit_limit' from ops.customers_query() c where c->>'id' = '41'"));
    }

    @Test
    void keepsInactiveBindingButRefusesNewAssignments() throws SQLException {
        var order = provider(ORDERS).read("EU", 52).orElseThrow();
        assertEquals(new RowVersion(52, 1), order.key());
        assertEquals(Instant.parse("2026-11-06T08:00:00Z"), order.updatedAt());
        assertEquals(LocalDate.of(2026, 11, 6), order.fields().get("orderDate"));
        assertEquals(new BigDecimal("0.00"), order.fields().get("amount"));
        assertEquals("C43", "C" + order.fields().get("customer"));
        var customer = provider(CUSTOMERS).read("EU", (Long) order.fields().get("customer")).orElseThrow();
        assertEquals(false, customer.fields().get("active"));
        assertEquals("Archive Mill", customer.fields().get("name"));
        assertEquals("C41", scalar(observer, """
                select string_agg('C'||(c->>'id'), ',') from ops.customers_query() c where (c->>'active')::boolean
                """));
        for (long invalid : List.of(42L, 43L)) {
            assertEquals(REJECTED, save(ORDERS, "east", "EU", new Edit(UPDATE, 51, 3, Map.of("customer", invalid))).outcome());
            var insert = new Edit(INSERT, 0, 0, Map.of("customer", invalid, "product", 1L,
                    "orderDate", LocalDate.of(2026, 11, 6), "amount", new BigDecimal("0.00"), "owner", "Dispatch"));
            assertEquals(REJECTED, save(ORDERS, "east", "EU", insert).outcome());
        }
        assertEquals(REJECTED, save(CUSTOMERS, "east", "EU", new Edit(DELETE, 43, 1, Map.of())).outcome());
        assertEquals(41L, provider(ORDERS).read("EU", 51).orElseThrow().fields().get("customer"));
    }

    @Test
    void lookupsAreReadOnlyEvenForTheEditor() throws SQLException {
        for (var source : List.of(editor, observer, visitor)) {
            assertEquals("P2 Copper sheet", scalar(source, "select 'P'||id||' '||name from ops.products_view where id = 2"));
            assertEquals("E1 Sam Vale", scalar(source, "select 'E'||id||' '||name from ops.employees_view where id = 1"));
            for (String target : List.of("product", "employee", "products_view", "employees_view")) {
                denied(source, "update ops." + target + " set name = 'changed' where id = 1");
            }
        }
    }

    @Test
    void staleCustomerUpdateCannotOverwriteTheWinner() {
        var first = save(CUSTOMERS, "east", "EU", new Edit(UPDATE, 41, 4, Map.of("phone", "0202")));
        assertEquals(List.of(new RowVersion(41, 5)), first.rows());
        var stale = new Edit(UPDATE, 41, 4, Map.of("creditLimit", new BigDecimal("6600.00")));
        assertEquals(CONFLICT, save(CUSTOMERS, "west", "EU", stale).outcome());
        var row = provider(CUSTOMERS).read("EU", 41).orElseThrow();
        assertEquals("0202", row.fields().get("phone"));
        assertEquals(new BigDecimal("6000.00"), row.fields().get("creditLimit"));
        assertEquals(1L, row.fields().get("accountManager"));
    }

    @Test
    void generatedOrderKeyAndExactMoneySurviveReceiptLookup() {
        var maximum = new BigDecimal("99999999999999999.99");
        var insert = new Edit(INSERT, 0, 0, Map.of("customer", 41L, "product", 2L, "amount", maximum,
                "orderDate", LocalDate.of(2026, 11, 7), "owner", "Receiving"));
        var key = save(ORDERS, "east", "EU", insert).rows().getFirst();
        assertTrue(key.id() >= 100);
        assertEquals(1, key.version());
        var invalid = new Edit(UPDATE, key.id(), 1, Map.of("amount", new BigDecimal("1.234")));
        assertEquals(REJECTED, save(ORDERS, "east", "EU", invalid).outcome());
        var row = provider(ORDERS).read("EU", key.id()).orElseThrow();
        assertEquals(maximum, row.fields().get("amount"));
        assertEquals("Draft", row.fields().get("status"));
        assertEquals(key, row.key());
        assertEquals(COMMITTED, save(ORDERS, "east", "EU", new Edit(DELETE, key.id(), 1, Map.of())).outcome());
        assertTrue(provider(ORDERS).read("EU", key.id()).isEmpty());
    }

    private Result save(PostgresTable table, String subject, String region, Edit edit) {
        var changes = new ChangeSet(region, List.of(edit));
        var submission = new Submission(APP, 1, scope(table), UUID.randomUUID(), changes, context(subject));
        var accepted = assertInstanceOf(Accepted.class, operations.reserve(submission));
        var result = provider(table).apply(accepted, changes);
        var proof = provider(table).receipt(operations.find(accepted.operation().id()).orElseThrow());
        if (result.outcome() == COMMITTED) assertEquals(result, proof.orElseThrow());
        else assertTrue(proof.isEmpty());
        return result;
    }

    private static String scope(PostgresTable table) {
        return table == ORDERS ? "orders-table" : "customers-table";
    }

    private PostgresProvider provider(PostgresTable table) {
        return new PostgresProvider(editor, APP, scope(table), table);
    }

    private static RequestContext context(String subject) {
        return new RequestContext(new SubjectId(subject), CorrelationId.create());
    }

    private PGSimpleDataSource login(java.sql.Statement sql, String role) throws SQLException {
        String password = UUID.randomUUID().toString();
        sql.execute("create role " + role + " login password '" + password + "'");
        return source(role, password);
    }

    private PGSimpleDataSource source(String role, String password) {
        var source = new PGSimpleDataSource();
        source.setURL(business.getJdbcUrl());
        source.setUser(role);
        source.setPassword(password);
        return source;
    }

    private static String scalar(PGSimpleDataSource source, String sql) throws SQLException {
        try (var connection = source.getConnection(); var statement = connection.createStatement();
                var rows = statement.executeQuery(sql)) {
            assertTrue(rows.next());
            var value = rows.getString(1);
            assertFalse(rows.next());
            return value;
        }
    }

    private static void denied(PGSimpleDataSource source, String sql) throws SQLException {
        try (var connection = source.getConnection(); var statement = connection.createStatement()) {
            assertEquals("42501", assertThrows(SQLException.class, () -> statement.execute(sql)).getSQLState());
        }
    }
}
