package dev.mars.annper.changes;

/** The answer to a submission. Only {@link Accepted} permits the caller to execute the change. */
public sealed interface Reservation {

    record Accepted(Operation operation) implements Reservation {}

    /** The same submission arrived before. */
    record Repeated(Operation earlier) implements Reservation {}

    /** The key was already used with different input. */
    record KeyReused() implements Reservation {}

    /** The version does not exist, is not published yet, or was withdrawn or retired. */
    record NotAdmitted() implements Reservation {}
}
