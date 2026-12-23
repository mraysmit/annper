package dev.mars.annper.values;

import java.util.Objects;

/** Who asked for a piece of work, and the ID that traces it. */
public record RequestContext(SubjectId subject, CorrelationId correlation) {

    public RequestContext {
        Objects.requireNonNull(subject);
        Objects.requireNonNull(correlation);
    }
}
