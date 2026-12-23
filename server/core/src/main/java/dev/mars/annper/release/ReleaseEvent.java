package dev.mars.annper.release;

import dev.mars.annper.values.RequestContext;
import java.time.Instant;

/** One state change of one version. The changes of one release share a publication revision. */
public record ReleaseEvent(
        long revision, int version, PublicationState state, String reason, RequestContext changedBy, Instant changedAt) {}
