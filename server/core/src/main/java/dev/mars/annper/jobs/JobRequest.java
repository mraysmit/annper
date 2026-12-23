package dev.mars.annper.jobs;

import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.RequestContext;
import java.util.UUID;

/**
 * Work to do without the browser.
 *
 * @param key chosen by the caller, who sends it again when repeating the request
 * @param input what the job works on, as JSON
 * @param maxAttempts how often the job may start. Use 1 unless running it twice is harmless
 * @param by the original request. The job keeps its correlation ID
 */
public record JobRequest(
        String type, ApplicationId application, int version, UUID key, String input, int maxAttempts, RequestContext by) {

    public JobRequest {
        if (maxAttempts < 1) throw new IllegalArgumentException("A job needs at least one attempt");
    }
}
