package dev.mars.annper.api;

import dev.mars.annper.values.CorrelationId;
import io.quarkus.runtime.configuration.MemorySize;
import io.quarkus.vertx.http.runtime.filters.Filters;
import io.vertx.ext.web.RoutingContext;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Singleton;
import java.time.Duration;
import java.util.List;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;
import org.jboss.logging.MDC;
import tools.jackson.databind.json.JsonMapper;

/**
 * Gives every request a correlation ID before anything else handles it. The response and each log line carry it.
 * Logs how each API request ended, except health checks.
 */
@Singleton
class CorrelationIds {
    private static final Logger LOG = Logger.getLogger(CorrelationIds.class);
    private static final String HEADER = "X-Correlation-ID";
    private static final String LOG_FIELD = "correlationId";
    private static final JsonMapper JSON = JsonMapper.builder().build();
    // Ant Design injects styles at runtime. Vite serves scripts from this host.
    private static final String CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            + "img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; "
            + "object-src 'none'; frame-ancestors 'none'; form-action 'self'";
    /** Higher numbers run first. Quarkus checks sign-in at 200. */
    private static final int BEFORE_SIGN_IN = 1000;

    void register(@Observes Filters filters,
                  @ConfigProperty(name = "annper.requests.per-second") int perSecond,
                  @ConfigProperty(name = "annper.requests.burst") int burst,
                  @ConfigProperty(name = "annper.requests.concurrency") int concurrency,
                  @ConfigProperty(name = "quarkus.http.limits.max-body-size") MemorySize maxBodySize) {
        var limiter = new RequestLimiter(perSecond, burst, concurrency, System::nanoTime);
        long maxBytes = maxBodySize.asLongValue();
        filters.register(context -> {
            var id = CorrelationId.keepOrCreate(context.request().getHeader(HEADER)).toString();
            MDC.put(LOG_FIELD, id);
            context.response().putHeader(HEADER, id);
            context.addHeadersEndHandler(_ -> secureHeaders(context));
            if (context.normalizedPath().startsWith("/api/") || context.normalizedPath().startsWith("/auth/")) {
                context.response().putHeader("Cache-Control", "no-store");
            }

            var route = loggedRoute(context.normalizedPath());
            if (route != null) {
                var method = loggedMethod(context.request().method().name());
                long started = System.nanoTime();
                context.addEndHandler(_ -> LOG.infof("%s %s answered %d in %d ms", method, route,
                        context.response().getStatusCode(), Duration.ofNanos(System.nanoTime() - started).toMillis()));
            }
            // Count the transport peer across all routes, without trusting forwarding headers or source ports.
            var socket = context.request().connection().remoteAddress(true);
            String peer = socket == null ? null : socket.hostAddress();
            if (!limiter.acquire(peer)) {
                var problem = new Problem("urn:annper:problem:rate-limited", 429, "rate-limited", "Too many requests",
                        "Wait before trying again.", id, true, "rejected", List.of());
                context.response().putHeader("Retry-After", "1");
                reject(context, problem);
                return;
            }
            context.addEndHandler(_ -> limiter.release(peer));
            // Quarkus 4.0.1 sends Connection: close even on HTTP/2 for an oversized Content-Length.
            // Reply on this stream only. Quarkus still enforces the same limit on streamed bodies.
            String length = context.request().getHeader("Content-Length");
            if (length != null && Long.parseLong(length) > maxBytes) {
                reject(context, new Problem("urn:annper:problem:request-too-large", 413, "request-too-large",
                        "Request too large", "The request exceeds the size limit.", id, false, "rejected", List.of()));
                return;
            }
            context.next();
        }, BEFORE_SIGN_IN);
    }

    private static void reject(RoutingContext context, Problem problem) {
        if (!context.request().isEnded()) context.request().resume();
        context.response().setStatusCode(problem.status()).putHeader("Cache-Control", "no-store")
                .putHeader("Content-Type", Problem.MEDIA).end(JSON.writeValueAsString(problem));
    }

    private static void secureHeaders(RoutingContext context) {
        var response = context.response();
        response.putHeader("Content-Security-Policy", CSP)
                .putHeader("X-Frame-Options", "DENY")
                .putHeader("X-Content-Type-Options", "nosniff")
                .putHeader("Referrer-Policy", "no-referrer")
                .putHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        if (context.request().connection().isSsl()) {
            response.putHeader("Strict-Transport-Security", "max-age=31536000");
        }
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
