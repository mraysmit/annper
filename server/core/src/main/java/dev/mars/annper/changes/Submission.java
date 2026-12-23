package dev.mars.annper.changes;

import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.RequestContext;
import java.util.UUID;

/**
 * One intention to change business data.
 *
 * @param version the version of the application the change was prepared under
 * @param scope what the key belongs to, such as a dataset and its operation. The same key in another scope is another intention
 * @param key chosen by the caller, who sends it again when repeating the request
 * @param input the digest of the normalized input. The input itself is never kept
 */
public record Submission(ApplicationId application, int version, String scope, UUID key, Digest input, RequestContext by) {}
