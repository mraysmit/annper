package dev.mars.annper.adapter.store.postgres;

import dev.mars.annper.jobs.Claim;
import dev.mars.annper.jobs.Job;
import dev.mars.annper.jobs.JobRequest;
import dev.mars.annper.jobs.JobState;
import dev.mars.annper.jobs.JobStore;
import dev.mars.annper.jobs.Lease;
import dev.mars.annper.values.ApplicationId;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import javax.sql.DataSource;

/** Leases use the database's clock, so workers do not need equal clocks. */
public final class PostgresJobs implements JobStore {

    private static final Set<JobState> ENDS = Set.of(
            JobState.SUCCEEDED, JobState.FAILED, JobState.CANCELLED, JobState.OUTCOME_UNKNOWN);

    private final Database database;

    public PostgresJobs(DataSource source) {
        database = new Database(source);
    }

    @Override
    public Optional<Job> enqueue(JobRequest request) {
        return database.transaction(sql -> {
            var owner = request.by().subject().value();
            var application = request.application().value();
            var queued = sql.first("""
                    insert into job (type, owner, application, version, key, input, max_attempts, correlation_id)
                    values (?, ?, ?, ?, ?, ?, ?, ?) on conflict (owner, application, key) do nothing returning *
                    """, PostgresJobs::job, request.type(), owner, application, request.version(), request.key(),
                    request.input(), request.maxAttempts(), request.by().correlation().value());
            return queued.or(() -> sql.first("""
                    select * from job where owner = ? and application = ? and key = ? and type = ? and input = ?
                    """, PostgresJobs::job, owner, application, request.key(), request.type(), request.input()));
        });
    }

    @Override
    public Optional<Job> find(UUID id) {
        return database.transaction(sql -> sql.first("select * from job where id = ?", PostgresJobs::job, id));
    }

    @Override
    public Optional<Claim> claim(UUID worker, Set<String> types, Duration lease) {
        return database.transaction(sql -> {
            record Taken(Job job, UUID token) {}
            var taken = sql.first("""
                    update job set state = 'RUNNING', attempts = attempts + 1, worker = ?, claim = gen_random_uuid(),
                        lease_until = clock_timestamp() + ? * interval '1 millisecond',
                        started_at = coalesce(started_at, clock_timestamp())
                    where id = (select id from job where state = 'QUEUED' and type = any (?)
                                order by queued_at, id limit 1 for update skip locked)
                    returning *
                    """, row -> new Taken(job(row), row.getObject("claim", UUID.class)), worker, lease.toMillis(), types);
            return taken.map(it -> new Claim(it.job(), it.token(),
                    sql.admission(it.job().request().application(), it.job().request().version()).isPresent()));
        });
    }

    @Override
    public Lease renew(Claim claim, int progress, Duration lease) {
        var state = database.transaction(sql -> sql.first("""
                update job set progress = ?, lease_until = clock_timestamp() + ? * interval '1 millisecond'
                where id = ? and claim = ? and lease_until > clock_timestamp() returning state
                """, row -> JobState.valueOf(row.getString(1)), progress, lease.toMillis(), claim.job().id(), claim.token()));
        if (state.isEmpty()) return Lease.LOST;
        return state.get() == JobState.CANCELLATION_REQUESTED ? Lease.CANCEL : Lease.HELD;
    }

    @Override
    public boolean finish(Claim claim, JobState end, String issue) {
        if (!ENDS.contains(end)) throw new IllegalArgumentException("A job cannot end as " + end);
        return database.transaction(sql -> sql.update("""
                update job set state = ?, issue = ?, ended_at = clock_timestamp(), claim = null, lease_until = null, worker = null
                where id = ? and claim = ? and lease_until > clock_timestamp()
                """, end.name(), issue, claim.job().id(), claim.token())) == 1;
    }

    @Override
    public boolean cancel(UUID id) {
        return database.transaction(sql -> sql.update("""
                update job set state = case state when 'QUEUED' then 'CANCELLED' else 'CANCELLATION_REQUESTED' end,
                    ended_at = case state when 'QUEUED' then clock_timestamp() end
                where id = ? and state in ('QUEUED', 'RUNNING', 'CANCELLATION_REQUESTED')
                """, id)) == 1;
    }

    @Override
    public int recoverExpired() {
        return database.transaction(sql -> sql.update("""
                update job set
                    state = case when attempts = max_attempts then 'OUTCOME_UNKNOWN'
                                 when state = 'CANCELLATION_REQUESTED' then 'CANCELLED'
                                 else 'QUEUED' end,
                    ended_at = case when attempts = max_attempts or state = 'CANCELLATION_REQUESTED' then clock_timestamp() end,
                    issue = 'worker-lost', claim = null, lease_until = null, worker = null
                where claim is not null and lease_until <= clock_timestamp()
                """));
    }

    @Override
    public void workerSeen(UUID worker) {
        database.transaction(sql -> {
            sql.update("""
                    insert into worker (id) values (?) on conflict (id) do update set last_seen_at = clock_timestamp()
                    """, worker);
            // Each start of a worker has a new ID, so old rows would pile up.
            return sql.update("delete from worker where last_seen_at < clock_timestamp() - interval '1 day'");
        });
    }

    @Override
    public Optional<Instant> workerLastSeen() {
        return database.transaction(sql -> sql.first("select last_seen_at from worker order by last_seen_at desc limit 1",
                row -> Sql.instant(row, "last_seen_at")));
    }

    private static Job job(ResultSet row) throws SQLException {
        var request = new JobRequest(row.getString("type"), new ApplicationId(row.getString("application")),
                row.getInt("version"), row.getObject("key", UUID.class), row.getString("input"), row.getInt("max_attempts"),
                Sql.context(row, "owner"));
        return new Job(row.getObject("id", UUID.class), request, JobState.valueOf(row.getString("state")),
                row.getInt("attempts"), row.getInt("progress"), row.getString("issue"), Sql.instant(row, "queued_at"),
                Sql.instant(row, "started_at"), Sql.instant(row, "ended_at"));
    }
}
