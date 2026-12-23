package dev.mars.annper.values;

import java.util.Objects;
import java.util.UUID;

/** Names one piece of work in responses, log lines, audit records and jobs, so that support can trace it. */
public record CorrelationId(UUID value) {

    public CorrelationId {
        Objects.requireNonNull(value);
    }

    public static CorrelationId create() {
        return new CorrelationId(UUID.randomUUID());
    }

    /**
     * Keeps the ID a caller sent, so that the caller can still quote it if the answer never arrives.
     * Creates a new one if the caller sent nothing or something other than a UUID.
     */
    public static CorrelationId keepOrCreate(String sent) {
        if (sent == null) return create();
        try {
            return new CorrelationId(UUID.fromString(sent));
        } catch (IllegalArgumentException notAUuid) {
            return create();
        }
    }

    @Override
    public String toString() {
        return value.toString();
    }
}
