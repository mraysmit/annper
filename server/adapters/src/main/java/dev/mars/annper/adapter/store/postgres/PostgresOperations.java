package dev.mars.annper.adapter.store.postgres;

import dev.mars.annper.changes.Operation;
import dev.mars.annper.changes.OperationStore;
import dev.mars.annper.changes.Outcome;
import dev.mars.annper.changes.Reservation;
import dev.mars.annper.changes.Submission;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.SubjectId;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;

public final class PostgresOperations implements OperationStore {

    private final Database database;

    public PostgresOperations(DataSource source) {
        database = new Database(source);
    }

    @Override
    public Reservation reserve(Submission submission) {
        return database.transaction(sql -> {
            var revision = sql.admission(submission.application(), submission.version());
            if (revision.isPresent()) {
                // If an equal key is being inserted at this moment, this waits for it and then inserts nothing.
                var accepted = sql.first("""
                        insert into operation (subject, application, version, publication_revision, scope, key, input_digest, correlation_id)
                        values (?, ?, ?, ?, ?, ?, ?, ?)
                        on conflict (subject, application, scope, key) do nothing returning *
                        """, PostgresOperations::operation, submission.by().subject().value(),
                        submission.application().value(), submission.version(), revision.getAsLong(), submission.scope(),
                        submission.key(), submission.input().value(), submission.by().correlation().value());
                if (accepted.isPresent()) return new Reservation.Accepted(accepted.get());
            }
            // An earlier submission is still reported after its version was withdrawn.
            var earlier = find(sql, submission.by().subject(), submission.application(), submission.scope(), submission.key());
            if (earlier.isEmpty()) return new Reservation.NotAdmitted();
            return earlier.get().submission().input().equals(submission.input())
                    ? new Reservation.Repeated(earlier.get()) : new Reservation.KeyReused();
        });
    }

    @Override
    public Optional<Operation> find(UUID id) {
        return database.transaction(sql -> sql.first("select * from operation where id = ?", PostgresOperations::operation, id));
    }

    @Override
    public Optional<Operation> find(SubjectId subject, ApplicationId application, String scope, UUID key) {
        return database.transaction(sql -> find(sql, subject, application, scope, key));
    }

    @Override
    public boolean settle(UUID id, Outcome outcome) {
        if (outcome == Outcome.IN_PROGRESS) throw new IllegalArgumentException("An operation cannot start again");
        return database.transaction(sql -> sql.update("""
                update operation set outcome = ?, settled_at = clock_timestamp()
                where id = ? and outcome in ('IN_PROGRESS', 'UNKNOWN')
                """, outcome.name(), id)) == 1;
    }

    private static Optional<Operation> find(Sql sql, SubjectId subject, ApplicationId application, String scope, UUID key) {
        return sql.first("select * from operation where subject = ? and application = ? and scope = ? and key = ?",
                PostgresOperations::operation, subject.value(), application.value(), scope, key);
    }

    private static Operation operation(ResultSet row) throws SQLException {
        var submission = new Submission(new ApplicationId(row.getString("application")), row.getInt("version"),
                row.getString("scope"), row.getObject("key", UUID.class), new Digest(row.getString("input_digest")),
                Sql.context(row, "subject"));
        return new Operation(row.getObject("id", UUID.class), submission, row.getLong("publication_revision"),
                Outcome.valueOf(row.getString("outcome")), Sql.instant(row, "accepted_at"), Sql.instant(row, "settled_at"));
    }
}
