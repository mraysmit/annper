package dev.mars.annper.adapter.store.postgres;

import dev.mars.annper.release.PublicationState;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.RequestContext;
import dev.mars.annper.values.SubjectId;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.Set;
import java.util.UUID;

/** The statements of one transaction. Values are always bound, never written into the SQL. */
final class Sql {

    interface Row<T> {
        T read(ResultSet row) throws SQLException;
    }

    /** Carries an {@link SQLException} out of a lambda. {@link Database} unwraps it. */
    static final class Failure extends RuntimeException {
        private static final long serialVersionUID = 1L;

        Failure(SQLException cause) {
            super(cause);
        }

        @Override
        public synchronized SQLException getCause() {
            return (SQLException) super.getCause();
        }
    }

    private final Connection connection;

    Sql(Connection connection) {
        this.connection = connection;
    }

    int update(String sql, Object... values) {
        try (var statement = prepare(sql, values)) {
            return statement.executeUpdate();
        } catch (SQLException failure) {
            throw new Failure(failure);
        }
    }

    <T> List<T> query(String sql, Row<T> mapper, Object... values) {
        try (var statement = prepare(sql, values); var rows = statement.executeQuery()) {
            var results = new ArrayList<T>();
            while (rows.next()) results.add(mapper.read(rows));
            return results;
        } catch (SQLException failure) {
            throw new Failure(failure);
        }
    }

    <T> Optional<T> first(String sql, Row<T> mapper, Object... values) {
        return query(sql, mapper, values).stream().findFirst();
    }

    /**
     * Checks that new work may start under a version, and holds off releases until this transaction ends.
     *
     * @return the publication revision, or empty if the version admits no work
     */
    OptionalLong admission(ApplicationId application, int version) {
        // Two statements on purpose. If the lock had to wait for a release, only a new statement sees the released state.
        var revision = first("select revision from publication where application = ? for share",
                row -> row.getLong(1), application.value());
        var state = first("select state from definition_state where application = ? and version = ?",
                row -> PublicationState.valueOf(row.getString(1)), application.value(), version);
        return state.isPresent() && state.get().admitsWork() ? OptionalLong.of(revision.orElseThrow()) : OptionalLong.empty();
    }

    static Instant instant(ResultSet row, String column) throws SQLException {
        var time = row.getObject(column, OffsetDateTime.class);
        return time == null ? null : time.toInstant();
    }

    static RequestContext context(ResultSet row, String subject) throws SQLException {
        return new RequestContext(new SubjectId(row.getString(subject)),
                new CorrelationId(row.getObject("correlation_id", UUID.class)));
    }

    private PreparedStatement prepare(String sql, Object[] values) throws SQLException {
        var statement = connection.prepareStatement(sql);
        for (int i = 0; i < values.length; i++) {
            var value = values[i] instanceof Set<?> set ? connection.createArrayOf("text", set.toArray()) : values[i];
            statement.setObject(i + 1, value);
        }
        return statement;
    }
}
