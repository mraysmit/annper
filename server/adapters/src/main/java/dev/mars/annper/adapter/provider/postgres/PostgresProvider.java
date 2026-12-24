package dev.mars.annper.adapter.provider.postgres;

import dev.mars.annper.changes.BusinessProvider;
import dev.mars.annper.changes.ChangeSet;
import dev.mars.annper.changes.Operation;
import dev.mars.annper.changes.Outcome;
import dev.mars.annper.changes.Reservation;
import dev.mars.annper.values.ApplicationId;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import javax.sql.DataSource;

/** A single authorized business target. This datasource must be independent of the platform store. */
public final class PostgresProvider implements BusinessProvider {
    private final DataSource source;
    private final ApplicationId application;
    private final String scope;
    private final PostgresTable table;

    public PostgresProvider(DataSource source, ApplicationId application, String scope, PostgresTable table) {
        this.source = Objects.requireNonNull(source);
        this.application = Objects.requireNonNull(application);
        if (scope.isBlank()) throw new IllegalArgumentException("Missing operation scope");
        this.scope = scope;
        this.table = Objects.requireNonNull(table);
    }

    @Override
    public Optional<Row> read(String partition, long id) {
        if (partition.isBlank()) throw new IllegalArgumentException("Missing row scope");
        try (var connection = source.getConnection()) {
            return table.read(connection, partition, id);
        } catch (SQLException failure) {
            throw new IllegalStateException("Business row lookup failed", failure);
        }
    }

    @Override
    public Result apply(Reservation.Accepted reservation, ChangeSet changes) {
        var operation = reservation.operation();
        var submission = operation.submission();
        if (operation.outcome() != Outcome.IN_PROGRESS || !matches(operation) || !table.accepts(changes)
                || !changes.digest(submission.version()).equals(submission.input())) {
            return result(Outcome.REJECTED);
        }
        boolean committing = false;
        try (var connection = source.getConnection()) {
            connection.setAutoCommit(false);
            try {
                // The unique insert waits for any competing transaction before deciding who can write.
                if (!reserve(connection, operation, changes.edits().size())) {
                    var existing = receipt(connection, operation);
                    connection.rollback();
                    return existing.orElseGet(() -> result(Outcome.REJECTED));
                }
                var rows = new ArrayList<RowVersion>();
                for (var edit : changes.edits()) {
                    var changed = table.execute(connection, changes.partition(), submission.by().subject().value(), edit);
                    if (changed.isEmpty()) {
                        connection.rollback();
                        return result(Outcome.CONFLICT);
                    }
                    rows.add(changed.get());
                }
                recordRows(connection, operation, rows);
                committing = true;
                connection.commit();
                return new Result(Outcome.COMMITTED, rows);
            } catch (SQLException failure) {
                if (committing) return result(Outcome.UNKNOWN);
                try {
                    connection.rollback();
                } catch (SQLException lost) {
                    return result(Outcome.UNKNOWN);
                }
                String state = failure.getSQLState();
                return result(state != null && (state.startsWith("22") || state.startsWith("23"))
                        ? Outcome.REJECTED : Outcome.FAILED);
            } catch (RuntimeException failure) {
                connection.rollback();
                throw failure;
            }
        } catch (SQLException unavailable) {
            return result(committing ? Outcome.UNKNOWN : Outcome.FAILED);
        }
    }

    private static Result result(Outcome outcome) {
        return new Result(outcome, List.of());
    }

    private boolean matches(Operation operation) {
        return application.equals(operation.submission().application()) && scope.equals(operation.submission().scope());
    }

    private static void identity(PreparedStatement statement, Operation operation) throws SQLException {
        var submission = operation.submission();
        statement.setQueryTimeout(30);
        statement.setObject(1, operation.id());
        statement.setString(2, submission.application().value());
        statement.setInt(3, submission.version());
        statement.setString(4, submission.by().subject().value());
        statement.setString(5, submission.scope());
        statement.setObject(6, submission.key());
        statement.setString(7, submission.input().value());
    }

    private static boolean reserve(Connection connection, Operation operation, int count) throws SQLException {
        try (var insert = connection.prepareStatement("""
                insert into annper_evidence.receipt
                    (operation_id, application, definition_version, subject, scope, request_key, input_digest, row_count)
                values (?, ?, ?, ?, ?, ?, ?, ?) on conflict do nothing
                """)) {
            identity(insert, operation);
            insert.setInt(8, count);
            return insert.executeUpdate() == 1;
        }
    }

    private static void recordRows(Connection connection, Operation operation, List<RowVersion> rows) throws SQLException {
        try (var insert = connection.prepareStatement("""
                insert into annper_evidence.changed_row (operation_id, ordinal, row_id, row_version) values (?, ?, ?, ?)
                """)) {
            insert.setQueryTimeout(30);
            insert.setObject(1, operation.id());
            for (int i = 0; i < rows.size(); i++) {
                insert.setInt(2, i);
                insert.setLong(3, rows.get(i).id());
                insert.setLong(4, rows.get(i).version());
                if (insert.executeUpdate() != 1) throw new SQLException("Missing row evidence");
            }
        }
    }

    @Override
    public Optional<Result> receipt(Operation operation) {
        if (!matches(operation)) return Optional.empty();
        try (var connection = source.getConnection()) {
            return receipt(connection, operation);
        } catch (SQLException failure) {
            throw new IllegalStateException("Business receipt lookup failed", failure);
        }
    }

    private static Optional<Result> receipt(Connection connection, Operation operation) throws SQLException {
        try (var query = connection.prepareStatement("""
                select r.row_count, c.row_id, c.row_version
                from annper_evidence.receipt r join annper_evidence.changed_row c using (operation_id)
                where operation_id = ? and application = ? and definition_version = ? and subject = ?
                  and scope = ? and request_key = ? and input_digest = ?
                order by c.ordinal
                """)) {
            identity(query, operation);
            try (var evidence = query.executeQuery()) {
                if (!evidence.next()) return Optional.empty();
                int expected = evidence.getInt(1);
                var rows = new ArrayList<RowVersion>();
                do {
                    rows.add(new RowVersion(evidence.getLong(2), evidence.getLong(3)));
                } while (evidence.next());
                if (rows.size() != expected) throw new SQLException("Incomplete business receipt");
                return Optional.of(new Result(Outcome.COMMITTED, rows));
            }
        }
    }
}
