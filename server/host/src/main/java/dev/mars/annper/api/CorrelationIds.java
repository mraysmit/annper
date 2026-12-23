package dev.mars.annper.api;

import dev.mars.annper.values.CorrelationId;
import io.quarkus.vertx.http.runtime.filters.Filters;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Singleton;
import java.time.Duration;
import org.jboss.logging.Logger;
import org.jboss.logging.MDC;

/**
 * Gives every request a correlation ID before anything else handles it. The response and each log line carry it.
 * Logs how each API request ended, except health checks.
 */
@Singleton
class CorrelationIds {
    private static final Logger LOG = Logger.getLogger(CorrelationIds.class);
    private static final String HEADER = "X-Correlation-ID";
    private static final String LOG_FIELD = "correlationId";
    /** Higher numbers run first. Quarkus checks sign-in at 200. */
    private static final int BEFORE_SIGN_IN = 1000;

    void register(@Observes Filters filters) {
        filters.register(context -> {
            var id = CorrelationId.keepOrCreate(context.request().getHeader(HEADER)).toString();
            MDC.put(LOG_FIELD, id);
            context.response().putHeader(HEADER, id);

            // The path leaves out the query, which may hold private values.
            var path = context.normalizedPath();
            if (path.startsWith("/api/") && !path.startsWith("/api/v1/health")) {
                long started = System.nanoTime();
                context.addEndHandler(_ -> LOG.infof("%s %s answered %d in %d ms", context.request().method(), path,
                        context.response().getStatusCode(), Duration.ofNanos(System.nanoTime() - started).toMillis()));
            }
            context.next();
        }, BEFORE_SIGN_IN);
    }
}
