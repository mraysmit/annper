package dev.mars.annper.changes;

import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.SubjectId;
import java.util.Optional;
import java.util.UUID;

/** Keeps the record of every submitted change. Each method is one transaction. */
public interface OperationStore {

    /**
     * Records a submission before it executes. Of several equal submissions exactly one is accepted. The check that the
     * version admits work and the record are one step, so a withdrawal comes either before or after both.
     */
    Reservation reserve(Submission submission);

    /** A browser change must still belong to the active publication when reserved. */
    Reservation reserveCurrent(Submission submission, long revision);

    Optional<Operation> find(UUID id);

    /** Up to 20 submissions, unresolved first and then newest first, for one authenticated owner. */
    java.util.List<Operation> recent(SubjectId subject, ApplicationId application);

    /** Finds an operation when the caller never received its ID. */
    Optional<Operation> find(SubjectId subject, ApplicationId application, String scope, UUID key);

    /**
     * Records the outcome of an operation that is in progress or unknown.
     *
     * @return false if there is no such operation or its outcome is already final
     */
    boolean settle(UUID id, Outcome outcome);

    /** Claim a bounded batch for receipt checks. No claim grants permission to replay the write. */
    java.util.List<Operation> claimChecks();

    /** Deliver local invalidation exactly once for a separately proven, settled commit. */
    void deliver(UUID id);

    /** Empty while a relevant transaction may have committed without a delivered invalidation. */
    java.util.OptionalLong hubGeneration(String dataset);

    enum Delivery { PENDING, DELIVERED, ATTENTION, NONE }
    Delivery delivery(UUID id);
}
