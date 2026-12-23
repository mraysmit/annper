package dev.mars.annper.jobs;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** The queue of jobs and the workers that serve it. Each method is one transaction. */
public interface JobStore {

    /**
     * Queues a job. Repeating a request returns the job it created the first time.
     *
     * @return empty if the key already belongs to a job with a different type or input
     */
    Optional<Job> enqueue(JobRequest request);

    Optional<Job> find(UUID id);

    /** Takes the oldest queued job of the given types. No two workers get the same job. */
    Optional<Claim> claim(UUID worker, Set<String> types, Duration lease);

    /** Reports progress and extends the lease. */
    Lease renew(Claim claim, int progress, Duration lease);

    /** Records how a job ended. Returns false if the lease was lost, in which case nothing changes. */
    boolean finish(Claim claim, JobState end, String issue);

    /** Cancels a queued job, or asks the worker of a running one to stop. Returns false if the job has ended. */
    boolean cancel(UUID id);

    /**
     * Deals with jobs whose worker disappeared. A job with attempts left is queued again, or cancelled if somebody
     * asked for that. Any other job ends as {@link JobState#OUTCOME_UNKNOWN}.
     *
     * @return the number of jobs changed
     */
    int recoverExpired();

    /** Records that a worker is running. */
    void workerSeen(UUID worker);

    /** When any worker was last seen. */
    Optional<Instant> workerLastSeen();
}
