package dev.mars.annper.jobs;

/** What a worker learns when it renews its lease. */
public enum Lease {
    HELD,
    /** Still held, but the job should stop. */
    CANCEL,
    /** The lease ended or another worker has the job. Stop without recording a result. */
    LOST
}
