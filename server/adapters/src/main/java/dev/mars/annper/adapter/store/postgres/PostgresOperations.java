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
        return reserveCurrent(submission, -1);
    }

    @Override
    public Reservation reserveCurrent(Submission submission, long revisionRequired) {
        if (submission.expectedRows() == null) throw new IllegalArgumentException("Missing edit count");
        return database.transaction(sql -> {
            var revision = sql.admission(submission.application(), submission.version());
            if (revisionRequired >= 0 && (revision.orElse(-1) != revisionRequired || sql.first(
                    "select 1 from definition_state where application=? and version=? and state='PUBLISHED'",
                    row -> true, submission.application().value(), submission.version()).isEmpty())) {
                return new Reservation.NotAdmitted();
            }
            if (revisionRequired >= 0) {
                // Serialize just the admission check, never the provider call. After a lost acknowledgement
                // a second tab must not be able to bypass the original key with a fresh submission.
                var subject = submission.by().subject().value();
                var app = submission.application().value();
                sql.first("select pg_advisory_xact_lock(hashtext(?), hashtext(?))", row -> true,
                        subject, app + "/" + submission.scope());
                if (sql.first("""
                        select 1 from operation where subject=? and application=? and scope=?
                        and outcome in ('IN_PROGRESS','UNKNOWN') and key<>? limit 1
                        """, row -> true, subject, app, submission.scope(), submission.key()).isPresent()) {
                    return new Reservation.NotAdmitted();
                }
            }
            if (revision.isPresent()) {
                // If an equal key is being inserted at this moment, this waits for it and then inserts nothing.
                var accepted = sql.first("""
                        insert into operation (subject, application, version, publication_revision, scope, key,
                                               input_digest, expected_rows, correlation_id)
                        values (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        on conflict (subject, application, scope, key) do nothing returning *
                        """, PostgresOperations::operation, submission.by().subject().value(),
                        submission.application().value(), submission.version(), revision.getAsLong(), submission.scope(),
                        submission.key(), submission.input().value(), submission.expectedRows(), submission.by().correlation().value());
                if (accepted.isPresent()) return new Reservation.Accepted(accepted.get());
            }
            // An earlier submission is still reported after its version was withdrawn.
            var earlier = find(sql, submission.by().subject(), submission.application(), submission.scope(), submission.key());
            if (earlier.isEmpty()) return new Reservation.NotAdmitted();
            var original = earlier.get().submission();
            if (original.version() != submission.version() || !original.input().equals(submission.input())
                    || original.expectedRows() != null && !original.expectedRows().equals(submission.expectedRows())) {
                return new Reservation.KeyReused();
            }
            return new Reservation.Repeated(earlier.get());
        });
    }

    @Override
    public java.util.List<Operation> recent(SubjectId subject, ApplicationId application) {
        return database.transaction(sql -> sql.query("""
                select * from operation where subject=? and application=?
                order by (outcome in ('IN_PROGRESS','UNKNOWN')) desc, accepted_at desc, id desc limit 20
                """, PostgresOperations::operation, subject.value(), application.value()));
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
    public java.util.List<Operation> claimChecks() {
        return database.transaction(sql -> sql.query("""
                with due as (
                    select id from operation o where application='ops' and scope in ('orders','customers','inventory','associations')
                      and outcome in ('COMMITTED','IN_PROGRESS','UNKNOWN') and check_attempts < 8
                      and check_after <= now() and expected_rows is not null
                      and not exists(select from hub_change_event where operation_id=o.id)
                    order by check_after,accepted_at limit 16 for update skip locked
                )
                update operation o set check_attempts=check_attempts+1,
                    check_after=now()+interval '5 seconds' * power(2,check_attempts)
                from due where o.id=due.id returning o.*
                """, PostgresOperations::operation));
    }

    @Override
    public void deliver(UUID id) {
        database.transaction(sql -> {
            var scope = sql.first("""
                    update operation set check_after='infinity'
                    where id=? and application='ops' and scope in ('customers','orders','inventory','associations')
                      and outcome='COMMITTED' returning scope
                    """, row -> row.getString(1), id).orElseThrow(IllegalStateException::new);
            if (sql.update("insert into hub_change_event(operation_id) values(?) on conflict do nothing",id) == 1) {
                // Customer names also appear on the orders grid. Invalidate the dependent projection.
                sql.update("""
                        insert into hub_generation(dataset,generation)
                        select dataset,1 from (values ('orders'),('customers'),('inventory'),('associations')) as d(dataset)
                        where dataset=? or (dataset='orders' and ?='customers') order by dataset
                        on conflict(dataset) do update set generation=hub_generation.generation+1
                        """, scope, scope);
            }
            return null;
        });
    }

    static final String DELIVERY = """
                case when e.operation_id is not null then 'DELIVERED'
                    when o.outcome not in ('IN_PROGRESS','UNKNOWN','COMMITTED') then 'NONE'
                    when o.check_attempts>=8 then 'ATTENTION' else 'PENDING' end
                """;

    @Override
    public java.util.OptionalLong hubGeneration(String dataset) {
        // A single snapshot covers the provider-commit gap, receipt recovery and worker delivery.
        // In particular, check_attempts reaching its limit does not make an uncertain write safe.
        return database.transaction(sql -> sql.first("""
                select coalesce((select generation from hub_generation where dataset=?),0)
                where not exists (
                    select from operation o
                    where o.application='ops' and (o.scope=? or (o.scope='customers' and ?='orders'))
                      and o.outcome in ('IN_PROGRESS','UNKNOWN','COMMITTED')
                      and not exists (select from hub_change_event e where e.operation_id=o.id)
                )
                """, row -> java.util.OptionalLong.of(row.getLong(1)), dataset, dataset, dataset)
                .orElseGet(java.util.OptionalLong::empty));
    }

    @Override
    public Delivery delivery(UUID id) {
        return database.transaction(sql -> sql.first("select " + DELIVERY + """
                from operation o left join hub_change_event e on e.operation_id=o.id where o.id=?
                """, row -> Delivery.valueOf(row.getString(1)), id).orElseThrow());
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
                row.getObject("expected_rows", Integer.class), Sql.context(row, "subject"));
        return new Operation(row.getObject("id", UUID.class), submission, row.getLong("publication_revision"),
                Outcome.valueOf(row.getString("outcome")), Sql.instant(row, "accepted_at"), Sql.instant(row, "settled_at"));
    }
}
