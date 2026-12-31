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
            if (context.normalizedPath().startsWith("/api/v1/")) context.response().putHeader("Cache-Control", "no-store");

            var route = loggedRoute(context.normalizedPath());
            if (route != null) {
                var method = loggedMethod(context.request().method().name());
                long started = System.nanoTime();
                context.addEndHandler(_ -> LOG.infof("%s %s answered %d in %d ms", method, route,
                        context.response().getStatusCode(), Duration.ofNanos(System.nanoTime() - started).toMillis()));
            }
            context.next();
        }, BEFORE_SIGN_IN);
    }

    // Unknown paths and extension methods can both contain private caller input.
    private static String loggedRoute(String path) {
        return switch (path) {
            case "/api/v1/health", "/api/v1/health/live", "/api/v1/health/ready",
                    "/api/v1/health/started", "/api/v1/health/well" -> null;
            case "/api/v1/values/validate", "/api/v1/session", "/api/v1/openapi",
                    "/api/v1/studio", "/api/v1/studio/diagnostics", "/api/v1/studio/preview",
                    "/api/v1/hub/operations", "/api/v1/hub/layout",
                    "/api/v1/hub/orders/rows", "/api/v1/hub/customers/rows", "/api/v1/hub/employees/rows",
                    "/api/v1/hub/products/rows", "/api/v1/hub/orders/changes", "/api/v1/hub/customers/changes",
                    "/api/v1/hub/inventory/rows", "/api/v1/hub/inventory/changes",
                    "/api/v1/hub/regions/rows", "/api/v1/hub/sales/rows",
                    "/api/v1/hub/associations/rows", "/api/v1/hub/associations/changes",
                    "/api/v1/messages", "/api/v1/preferences/filters/ops.daily.orders" -> path;
            default -> path.startsWith("/api/") ? "unmatched" : null;
        };
    }

    private static String loggedMethod(String method) {
        return switch (method) {
            case "GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS", "HEAD" -> method;
            default -> "OTHER";
        };
    }
}
