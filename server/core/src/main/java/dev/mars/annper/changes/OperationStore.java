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

    Optional<Operation> find(UUID id);

    /** Finds an operation when the caller never received its ID. */
    Optional<Operation> find(SubjectId subject, ApplicationId application, String scope, UUID key);

    /**
     * Records the outcome of an operation that is in progress or unknown.
     *
     * @return false if there is no such operation or its outcome is already final
     */
    boolean settle(UUID id, Outcome outcome);
}
