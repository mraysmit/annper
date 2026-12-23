package dev.mars.annper.jobs;

import java.time.Instant;
import java.util.UUID;

/**
 * The durable record of a job.
 *
 * @param progress from 0 to 100
 * @param issue a stable code that explains a failure, or null
 */
public record Job(UUID id, JobRequest request, JobState state, int attempts, int progress, String issue,
        Instant queuedAt, Instant startedAt, Instant endedAt) {}
