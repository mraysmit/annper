package dev.mars.annper.changes;

/** What is known about the result of an operation. */
public enum Outcome {
    IN_PROGRESS, COMMITTED, REJECTED, CONFLICT, FAILED,
    /** The business database did not confirm whether it kept the change. Never submit the change again to find out. */
    UNKNOWN
}
