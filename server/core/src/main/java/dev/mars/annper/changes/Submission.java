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
 * @param expectedRows the number of edits reserved on the platform, null only for records predating this evidence
 */
public record Submission(ApplicationId application, int version, String scope, UUID key, Digest input,
                         Integer expectedRows, RequestContext by) {
    public Submission {
        if (expectedRows != null && expectedRows <= 0) throw new IllegalArgumentException("Invalid edit count");
    }

    /** Derive both pieces of evidence from the same immutable change set before reserving it. */
    public Submission(ApplicationId application, int version, String scope, UUID key, ChangeSet changes, RequestContext by) {
        this(application, version, scope, key, changes.digest(version), changes.edits().size(), by);
    }
}
