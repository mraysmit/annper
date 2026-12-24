package dev.mars.annper.adapter.provider.postgres;

import dev.mars.annper.changes.BusinessProvider.Row;
import dev.mars.annper.changes.BusinessProvider.RowVersion;
import dev.mars.annper.changes.ChangeSet;
import dev.mars.annper.changes.ChangeSet.Action;
import dev.mars.annper.changes.ChangeSet.Binary;
import dev.mars.annper.changes.ChangeSet.Edit;
import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/** Server-side binding for a single versioned table. Only registered physical names enter SQL. */
public final class PostgresTable {
    private static final Set<String> MANAGED = Set.of("id", "version", "partition_id", "updated_at", "updated_by", "deleted_at");
    private static final String VISIBLE = " where partition_id = ? and id = ? and deleted_at is null";
    private final String table;
    private final Map<String, Column> fields;
    private final String projection;

    public enum Type {
        TEXT(String.class), INT64(Long.class), DECIMAL(BigDecimal.class), BOOLEAN(Boolean.class),
        DATE(LocalDate.class), TIME(LocalTime.class), INSTANT(Instant.class), BINARY(Binary.class);

        private final Class<?> javaType;

        Type(Class<?> javaType) {
            this.javaType = javaType;
        }
    }

    public record Column(String name, Type type) {
        public Column {
            identifier(name);
            Objects.requireNonNull(type);
        }

        private Object read(ResultSet row) throws SQLException {
            return switch (type) {
                case INSTANT -> {
                    var time = row.getObject(name, OffsetDateTime.class);
                    yield time == null ? null : time.toInstant();
                }
                case BINARY -> {
                    var bytes = row.getBytes(name);
                    yield bytes == null ? null : new Binary(HexFormat.of().formatHex(bytes));
                }
                default -> row.getObject(name, type.javaType);
            };
        }
    }

    public PostgresTable(String schema, String name, Map<String, Column> fields) {
        table = identifier(schema) + "." + identifier(name);
        this.fields = Map.copyOf(fields);
        var names = new HashSet<>(MANAGED);
        this.fields.forEach((id, column) -> {
            if (id.isBlank() || !names.add(column.name())) throw new IllegalArgumentException("Invalid column mapping");
        });
        projection = "id, version, partition_id, updated_at, updated_by, deleted_at" + this.fields.values().stream()
                .map(column -> ", " + identifier(column.name())).collect(Collectors.joining());
    }

    private static String identifier(String name) {
        if (!name.matches("[a-z_][a-z0-9_]{0,62}")) throw new IllegalArgumentException("Invalid PostgreSQL identifier");
        return "\"" + name + "\"";
    }

    boolean accepts(ChangeSet changes) {
        for (var edit : changes.edits()) {
            for (var entry : edit.fields().entrySet()) {
                var column = fields.get(entry.getKey());
                var value = entry.getValue();
                if (column == null || value != null && !column.type().javaType.isInstance(value)) return false;
            }
        }
        return true;
    }

    Optional<Row> read(Connection connection, String partition, long id) throws SQLException {
        try (var query = connection.prepareStatement("select " + projection + " from " + table + VISIBLE)) {
            query.setQueryTimeout(30);
            query.setString(1, partition);
            query.setLong(2, id);
            try (var rows = query.executeQuery()) {
                if (!rows.next()) return Optional.empty();
                var result = row(rows);
                if (rows.next()) throw new SQLException("Ambiguous row identity");
                return Optional.of(result);
            }
        }
    }

    /** Empty means the original version is no longer visible. More than one match invalidates the whole batch. */
    Optional<RowVersion> execute(Connection connection, String partition, String subject, Edit edit) throws SQLException {
        var columns = edit.fields().keySet().stream().map(id -> identifier(fields.get(id).name())).toList();
        var sql = new StringBuilder();
        if (edit.action() == Action.INSERT) {
            sql.append("insert into ").append(table).append(" (partition_id, updated_by, updated_at, version");
            for (var name : columns) sql.append(", ").append(name);
            sql.append(") values (?, ?, clock_timestamp(), 1").append(", ?".repeat(columns.size())).append(")");
        } else {
            sql.append("update ").append(table).append(" set updated_by = ?, updated_at = clock_timestamp(), version = version + 1");
            if (edit.action() == Action.DELETE) sql.append(", deleted_at = clock_timestamp()");
            for (var name : columns) sql.append(", ").append(name).append(" = ?");
            sql.append(VISIBLE).append(" and version = ?");
        }
        sql.append(" returning ").append(projection);
        try (var statement = connection.prepareStatement(sql.toString())) {
            statement.setQueryTimeout(30);
            int index = 1;
            if (edit.action() == Action.INSERT) statement.setString(index++, partition);
            statement.setString(index++, subject);
            for (var value : edit.fields().values()) bind(statement, index++, value);
            if (edit.action() != Action.INSERT) {
                statement.setString(index++, partition);
                statement.setLong(index++, edit.id());
                statement.setLong(index, edit.version());
            }
            try (var rows = statement.executeQuery()) {
                if (!rows.next()) {
                    if (edit.action() == Action.INSERT) throw new SQLException("Insert produced no row");
                    return Optional.empty();
                }
                var saved = row(rows);
                if (!partition.equals(rows.getString("partition_id")) || !subject.equals(saved.updatedBy())
                        || (rows.getObject("deleted_at") != null) != (edit.action() == Action.DELETE)
                        || saved.key().id() <= 0 || saved.key().version() != edit.version() + 1
                        || edit.action() != Action.INSERT && saved.key().id() != edit.id()) {
                    throw new SQLException("Unexpected identity, version or audit fields after change");
                }
                if (rows.next()) throw new SQLException("A change affected multiple rows");
                for (var field : edit.fields().entrySet()) {
                    var actual = saved.fields().get(field.getKey());
                    if (field.getValue() instanceof BigDecimal expected && actual instanceof BigDecimal decimal
                            && expected.compareTo(decimal) == 0) continue;
                    if (!Objects.equals(field.getValue(), actual)) throw new SQLException("Lossy conversion", "22003");
                }
                return Optional.of(saved.key());
            }
        }
    }

    private static void bind(PreparedStatement statement, int index, Object value) throws SQLException {
        switch (value) {
            case Instant time -> statement.setObject(index, time.atOffset(ZoneOffset.UTC));
            case Binary binary -> statement.setBytes(index, binary.bytes());
            case null, default -> statement.setObject(index, value);
        }
    }

    private Row row(ResultSet row) throws SQLException {
        var values = new HashMap<String, Object>();
        for (var field : fields.entrySet()) values.put(field.getKey(), field.getValue().read(row));
        return new Row(new RowVersion(row.getLong("id"), row.getLong("version")),
                row.getObject("updated_at", OffsetDateTime.class).toInstant(), row.getString("updated_by"), values);
    }
}
