package dev.mars.annper.jobs;

public enum JobState {
    QUEUED, RUNNING, CANCELLATION_REQUESTED, SUCCEEDED, FAILED, CANCELLED,
    /** Its worker disappeared and the job may not run again, so nobody knows how far it got. */
    OUTCOME_UNKNOWN
}
