package dev.mars.annper.release;

import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.RequestContext;
import java.time.Instant;

/** One compiled version of an application configuration. It never changes. */
public record DefinitionVersion(
        ApplicationId application, int number, Digest digest, String content, RequestContext createdBy, Instant createdAt) {}
