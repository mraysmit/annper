package dev.mars.annper.adapter.provider.postgres;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Inspect effective grants by OID. The worker needs no access to the ops schema to check publication. */
final class BusinessGrants {
    private static final Set<String> LOGINS = Set.of("eu_editor", "eu_reader", "uk_reader", "ops_worker");
    private static final Set<String> EVIDENCE = Set.of("annper_evidence.receipt", "annper_evidence.changed_row");
    private static final Set<String> VIEWS = Set.of("ops.orders_view", "ops.employees_view", "ops.products_view",
            "ops.inventory_view", "ops.associations_view", "ops.sales_view", "ops.regions_view");
    private static final Map<String, Set<String>> FIELDS = Map.of(
            "ops.customer", Set.of("name", "segment", "email", "phone", "credit_limit", "active", "account_manager", "notes"),
            "ops.orders", Set.of("customer", "product", "order_date", "amount", "status", "owner"),
            "ops.stock", Set.of("available"),
            "ops.customer_product", Set.of("linked"));

    private BusinessGrants() {}

    static void verify(Connection connection, String role, boolean inventory, boolean extended) throws SQLException {
        try (var sql = connection.createStatement()) {
            sql.setQueryTimeout(10);
            try (var identity = sql.executeQuery("""
                    select session_user, current_user, to_regclass('public.publication') is null
                    """)) {
                if (!identity.next() || !role.equals(identity.getString(1)) || !role.equals(identity.getString(2))
                        || !identity.getBoolean(3)) throw new IllegalStateException("Unexpected business identity");
            }
            // Host logins share a single database. Only one needs to inspect the whole matrix.
            if (!role.equals("eu_editor") && !role.equals("ops_worker")) return;
            verifyRoles(sql);
            verifyTables(sql, inventory, extended);
        }
    }

    private static void verifyRoles(Statement sql) throws SQLException {
        var required = new HashSet<>(LOGINS);
        try (var rows = sql.executeQuery("""
                select r.rolname, r.rolcanlogin and not (
                  r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolreplication
                  or exists (select from pg_auth_members m where m.member=r.oid)
                  or has_database_privilege(r.oid,current_database(),'CREATE')
                  or has_schema_privilege(r.oid,'ops','CREATE')
                  or has_schema_privilege(r.oid,'annper_evidence','CREATE')
                  or has_function_privilege(r.oid,p.oid,'EXECUTE WITH GRANT OPTION')
                ) and has_schema_privilege(r.oid,'ops','USAGE') = (r.rolname<>'ops_worker')
                  and has_schema_privilege(r.oid,'annper_evidence','USAGE') = (r.rolname in ('eu_editor','ops_worker'))
                  and has_function_privilege(r.oid,p.oid,'EXECUTE') = (r.rolname<>'ops_worker')
                from pg_roles r cross join pg_proc p join pg_namespace n on p.pronamespace=n.oid
                where n.nspname='ops' and p.proname='customers_query' and p.pronargs=0
                  and r.rolname in ('eu_editor','eu_reader','uk_reader','ops_worker')
                """)) {
            while (rows.next()) {
                if (!rows.getBoolean(2)) throw new IllegalStateException("Unsafe business role " + rows.getString(1));
                required.remove(rows.getString(1));
            }
        }
        if (!required.isEmpty()) throw new IllegalStateException("Missing business role or customer query");
    }

    private static void verifyTables(Statement sql, boolean inventory, boolean extended) throws SQLException {
        var required = new HashSet<>(EVIDENCE);
        required.addAll(Set.of("ops.customer", "ops.orders", "ops.product", "ops.employee",
                "ops.orders_view", "ops.products_view", "ops.employees_view"));
        if (inventory) required.addAll(Set.of("ops.stock", "ops.inventory_view"));
        if (extended) required.addAll(Set.of("ops.customer_product", "ops.associations_view",
                "ops.regions_view", "ops.sales_view"));
        // has_column_privilege includes table-wide and PUBLIC grants. Check every column, including
        // those outside the projection, so an additional grant cannot expose e.g. a credit limit.
        try (var rows = sql.executeQuery("""
                select r.rolname, n.nspname || '.' || t.relname, a.attname,
                    has_column_privilege(r.oid,t.oid,a.attnum,'SELECT'),
                    has_column_privilege(r.oid,t.oid,a.attnum,'INSERT'),
                    has_column_privilege(r.oid,t.oid,a.attnum,'UPDATE'),
                    has_table_privilege(r.oid,t.oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
                      or has_column_privilege(r.oid,t.oid,a.attnum,
                         'REFERENCES,SELECT WITH GRANT OPTION,INSERT WITH GRANT OPTION,UPDATE WITH GRANT OPTION'),
                    t.relrowsecurity and (select count(*)=1 and bool_and(
                        polroles=array['eu_editor'::regrole::oid] and polcmd='*' and polqual is not null)
                        from pg_policy where polrelid=t.oid)
                from pg_roles r cross join pg_class t join pg_namespace n on t.relnamespace=n.oid
                join pg_attribute a on a.attrelid=t.oid and a.attnum>0 and not a.attisdropped
                where n.nspname in ('ops','annper_evidence') and t.relkind in ('r','p','v','m','f')
                  and r.rolname in ('eu_editor','eu_reader','uk_reader','ops_worker')
                """)) {
            while (rows.next()) {
                String login = rows.getString(1), table = rows.getString(2), column = rows.getString(3);
                required.remove(table);
                boolean editor = login.equals("eu_editor"), worker = login.equals("ops_worker");
                boolean evidence = EVIDENCE.contains(table), mutable = FIELDS.containsKey(table);
                boolean create = table.equals("ops.customer") || table.equals("ops.orders");
                boolean field = mutable && (FIELDS.get(table).contains(column)
                        || Set.of("version", "updated_by", "updated_at").contains(column));
                boolean select = (editor || worker) && evidence || editor && mutable || !worker && VIEWS.contains(table);
                boolean insert = editor && (evidence || create && (field || column.equals("partition_id")));
                boolean update = editor && (field || create && column.equals("deleted_at"));
                if (rows.getBoolean(4) != select || rows.getBoolean(5) != insert || rows.getBoolean(6) != update
                        || rows.getBoolean(7) || mutable && !rows.getBoolean(8)) {
                    throw new IllegalStateException("Incompatible business grants for " + login + " on " + table);
                }
            }
        }
        if (!required.isEmpty()) throw new IllegalStateException("Missing business tables or views");
    }
}
