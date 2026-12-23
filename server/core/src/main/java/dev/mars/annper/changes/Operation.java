package dev.mars.annper.changes;

import java.time.Instant;
import java.util.UUID;

/**
 * The durable record of one submission.
 *
 * @param publicationRevision the publication revision under which it was accepted
 * @param settledAt when the outcome last changed, or null while it is in progress
 */
public record Operation(
        UUID id, Submission submission, long publicationRevision, Outcome outcome, Instant acceptedAt, Instant settledAt) {}
