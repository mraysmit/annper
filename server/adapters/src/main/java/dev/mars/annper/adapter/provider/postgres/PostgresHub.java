package dev.mars.annper.adapter.provider.postgres;

import static dev.mars.annper.adapter.provider.postgres.PostgresTable.Type.*;

import dev.mars.annper.adapter.provider.postgres.PostgresTable.Column;
import dev.mars.annper.changes.BusinessProvider;
import dev.mars.annper.changes.HubTargets;
import dev.mars.annper.query.HubQueries;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.StoreUnavailable;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.sql.DataSource;

/** D-010. SQL identifiers and database identities never come from a draft or browser. */
public final class PostgresHub implements HubQueries, HubTargets {
    private final Map<String, DataSource> sources;
    private final boolean inventory;
    private final boolean extended;
    private static final Map<String, PostgresTable> TABLES = Map.of(
            "associations", new PostgresTable("ops","customer_product",Map.of("linked",new Column("linked",BOOLEAN))),
            "inventory", new PostgresTable("ops", "stock", Map.of("available", new Column("available", INT64))),
            "orders", new PostgresTable("ops", "orders", Map.of(
                    "customer", new Column("customer", INT64), "product", new Column("product", INT64),
                    "orderDate", new Column("order_date", DATE), "status", new Column("status", TEXT),
                    "amount", new Column("amount", DECIMAL), "owner", new Column("owner", TEXT))),
            "customers", new PostgresTable("ops", "customer", Map.of(
                    "name", new Column("name", TEXT), "segment", new Column("segment", TEXT),
                    "email", new Column("email", TEXT), "phone", new Column("phone", TEXT),
                    "creditLimit", new Column("credit_limit", DECIMAL), "active", new Column("active", BOOLEAN),
                    "accountManager", new Column("account_manager", INT64), "notes", new Column("notes", TEXT))));

    public PostgresHub(Map<String, DataSource> sources) {
        this(sources, false);
    }

    public PostgresHub(Map<String, DataSource> sources, boolean inventory) {
        this(sources, inventory, false);
    }

    public PostgresHub(Map<String, DataSource> sources, boolean inventory, boolean extended) {
        this.sources = Map.copyOf(sources);
        this.inventory = inventory || extended;
        this.extended = extended;
    }

    private DataSource source(String role) {
        var source = sources.get(role);
        if (source == null) throw new IllegalStateException("Business connection unavailable");
        return source;
    }

    @Override
    public BusinessProvider target(String dataset) {
        if (!TABLES.containsKey(dataset) || dataset.equals("inventory") && !inventory
                || dataset.equals("associations") && !extended) throw new SecurityException();
        return new PostgresProvider(source("eu_editor"), new ApplicationId("ops"), dataset, TABLES.get(dataset));
    }

    @Override
    public void verify() {
        for (var role : List.of("eu_editor", "eu_reader", "uk_reader")) {
            try (var connection = source(role).getConnection(); var check = connection.createStatement()) {
                check.setQueryTimeout(10);
                if (extended) {
                    try (var grants = check.executeQuery("""
                            select has_table_privilege('ops.regions_view','SELECT')
                               and has_table_privilege('ops.sales_view','SELECT')
                               and has_table_privilege('ops.associations_view','SELECT'),
                               has_table_privilege('ops.customer_product','SELECT'),
                               has_table_privilege('ops.customer_product','DELETE,TRUNCATE')
                               or has_any_column_privilege('ops.customer_product','INSERT')
                               or exists (
                                 select 1 from pg_attribute where attrelid='ops.customer_product'::regclass
                                 and attnum>0 and not attisdropped and has_column_privilege('ops.customer_product',attname,'UPDATE') <>
                                   (session_user='eu_editor' and attname in ('linked','version','updated_at','updated_by'))
                               )
                            """)) {
                        if (!grants.next() || !grants.getBoolean(1) || grants.getBoolean(2) != role.equals("eu_editor")
                                || grants.getBoolean(3)) throw new IllegalStateException("Incompatible relationship grants");
                    }
                }
                if (inventory) {
                    try (var grants = check.executeQuery("""
                            select has_table_privilege('ops.inventory_view','SELECT'),
                              has_table_privilege('ops.stock','SELECT'),
                              has_table_privilege('ops.stock','DELETE,TRUNCATE')
                              or has_any_column_privilege('ops.stock','INSERT')
                              or exists (
                                select 1 from pg_attribute
                                where attrelid='ops.stock'::regclass and attnum>0 and not attisdropped
                                and has_column_privilege('ops.stock',attname,'UPDATE') <>
                                  (session_user='eu_editor' and attname in ('available','version','updated_at','updated_by'))
                              )
                            """)) {
                        if (!grants.next() || !grants.getBoolean(1) || grants.getBoolean(2) != role.equals("eu_editor")
                                || grants.getBoolean(3)) throw new IllegalStateException("Incompatible stock grants");
                    }
                }
                try (var result = check.executeQuery("""
                        select session_user, to_regclass('public.publication') is null,
                          has_table_privilege('ops.orders_view','SELECT') and
                          has_table_privilege('ops.employees_view','SELECT') and
                          has_table_privilege('ops.products_view','SELECT') and
                          has_function_privilege('ops.customers_query()','EXECUTE'),
                          has_table_privilege('ops.orders','UPDATE,INSERT,DELETE') or
                          has_table_privilege('ops.customer','UPDATE,INSERT,DELETE')
                        """)) {
                    if (!result.next() || !role.equals(result.getString(1)) || !result.getBoolean(2)
                            || !result.getBoolean(3) || result.getBoolean(4) != role.equals("eu_editor")) {
                        throw new IllegalStateException("Incompatible business grants");
                    }
                }
                if (role.equals("eu_editor")) {
                    for (String table : List.of("ops.orders", "ops.customer", "annper_evidence.receipt", "annper_evidence.changed_row")) {
                        try (var result = check.executeQuery("select has_table_privilege('" + table + "','INSERT'),"
                                + "has_table_privilege('" + table + "','SELECT'),has_table_privilege('" + table + "','UPDATE')")) {
                            if (!result.next() || !result.getBoolean(1) || !result.getBoolean(2)
                                    || result.getBoolean(3) != table.startsWith("ops.")) {
                                throw new IllegalStateException("Missing business grant");
                            }
                        }
                    }
                }
            } catch (SQLException failure) {
                throw new StoreUnavailable(failure);
            }
        }
    }

    @Override
    public List<Map<String, Object>> read(String dataset, String region, boolean editor, Filter f) {
        if (!"EU".equals(region) && !"UK".equals(region) || editor && !"EU".equals(region)) throw new SecurityException();
        String role = editor ? "eu_editor" : "EU".equals(region) ? "eu_reader" : "uk_reader";
        if (!extended && java.util.Set.of("regions","sales","associations").contains(dataset)) throw new SecurityException();
        String query = switch (dataset) {
            case "regions" -> """
                    select id,version,region,name,kind as type,owner_name as owner,status,
                           parent_id as "parentId",parent,child_count as "childCount"
                    from ops.regions_view where region=?
                    """;
            case "sales" -> "select id,version,region,month,actual,target from ops.sales_view where region=?";
            case "associations" -> {
                if (f.customer()==null) throw new SecurityException();
                yield "select id,version,region,customer,product,linked from ops.associations_view where region=? and customer=?";
            }
            case "inventory" -> {
                if (!inventory || f.product() == null) throw new SecurityException();
                yield """
                        select id,version,product,region,warehouse,on_hand as "onHand",reserved,available,
                               reorder_at as "reorderAt",status from ops.inventory_view where region=? and product=?
                        """;
            }
            case "orders" -> """
                    select id, version, region, customer, product, order_date as "orderDate", amount,
                           status, owner, updated_at as "updatedAt"
                    from ops.orders_view where region = ?
                    """;
            case "customers" -> """
                    select (r->>'id')::bigint as id, r->>'version' as version, r->>'region' as region,
                           r->>'name' as name, r->>'segment' as segment, r->>'email' as email, r->>'phone' as phone,
                           (r->>'active')::boolean as active, r->>'account_manager' as "accountManager", r->>'notes' as notes
                    """ + (editor ? ", r->>'credit_limit' as \"creditLimit\"" : "")
                    + " from ops.customers_query() as t(r) where r->>'region' = ?";
            case "products" -> "select id, name from ops.products_view where true";
            case "employees" -> "select id, name from ops.employees_view where true";
            default -> throw new SecurityException();
        };
        var args = new ArrayList<Object>();
        if (TABLES.containsKey(dataset) || dataset.equals("regions") || dataset.equals("sales")) args.add(region);
        if (dataset.equals("associations")) args.add(f.customer());
        if (dataset.equals("inventory")) args.add(f.product());
        if (dataset.equals("orders")) {
            if (f.status() != null) { query += " and status = ?"; args.add(f.status()); }
            if (f.customer() != null) { query += " and customer = ?"; args.add(f.customer()); }
            if (f.region() != null) { query += " and region = ?"; args.add(f.region()); }
            if (f.from() != null) { query += " and order_date >= ?"; args.add(f.from()); }
            if (f.hideCancelled()) query += " and status <> 'Cancelled'";
            if (f.search() != null) {
                query += " and position(lower(?) in lower(owner || ' ' || status || ' O' || id::text)) > 0";
                args.add(f.search());
            }
        }
        query = "select * from (" + query + ") scoped where id > ?";
        args.add(f.after());
        if (f.id() != null) { query += " and id = ?"; args.add(f.id()); }
        query += " order by id limit 101";
        try (var connection = source(role).getConnection(); var statement = connection.prepareStatement(query)) {
            statement.setQueryTimeout(15);
            for (int i = 0; i < args.size(); i++) statement.setObject(i + 1, args.get(i));
            var out = new ArrayList<Map<String, Object>>();
            try (var rows = statement.executeQuery()) {
                var schema = rows.getMetaData();
                while (rows.next()) {
                    var row = new HashMap<String, Object>();
                    for (int i = 1; i <= schema.getColumnCount(); i++) {
                        var name = schema.getColumnLabel(i);
                        Object value = switch (name) {
                            case "id" -> dataset.equals("associations") ? "A" + f.customer() + "." + rows.getString(i)
                                    : dataset.substring(0, 1).toUpperCase(java.util.Locale.ROOT) + rows.getString(i);
                            case "customer" -> "C" + rows.getString(i);
                            case "product" -> "P" + rows.getString(i);
                            case "accountManager" -> "E" + rows.getString(i);
                            case "active", "linked" -> rows.getBoolean(i);
                            case "updatedAt" -> rows.getObject(i, OffsetDateTime.class).toInstant().toString();
                            default -> rows.getString(i);
                        };
                        row.put(name, value);
                    }
                    out.add(row);
                }
            }
            return out;
        } catch (SQLException failure) {
            throw new StoreUnavailable(failure);
        }
    }
}
