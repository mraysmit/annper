package dev.mars.annper.host;

import dev.mars.annper.jobs.JobStore;
import io.smallrye.health.api.Wellness;
import jakarta.enterprise.inject.Produces;
import jakarta.inject.Singleton;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.function.Predicate;
import org.eclipse.microprofile.health.HealthCheck;
import org.eclipse.microprofile.health.HealthCheckResponse;
import org.eclipse.microprofile.health.Readiness;
import org.jboss.logging.Logger;

/** The health checks. Anybody can read the answers, so they say only up or down. The log has the reason. */
@Singleton
class PlatformHealth {
    private static final Logger LOG = Logger.getLogger(PlatformHealth.class);
    /** Three times the interval at which a worker records a sign of life. */
    private static final Duration WORKER_LIMIT = Duration.ofSeconds(30);

    private final JobStore jobs;

    PlatformHealth(JobStore jobs) {
        this.jobs = jobs;
    }

    /** Under {@code /api/v1/health/ready}: whether the platform database answers a query. */
    @Produces
    @Readiness
    @Singleton
    HealthCheck database() {
        return check("Platform database", _ -> true);
    }

    /**
     * Under {@code /api/v1/health/well}: whether any worker is running. It is not part of readiness, because the web
     * server can still serve requests without a worker.
     */
    @Produces
    @Wellness
    @Singleton
    HealthCheck worker() {
        return check("Worker", seen -> seen.isPresent() && seen.get().isAfter(Instant.now().minus(WORKER_LIMIT)));
    }

    private HealthCheck check(String name, Predicate<Optional<Instant>> healthy) {
        return () -> {
            try {
                return HealthCheckResponse.named(name).status(healthy.test(jobs.workerLastSeen())).build();
            } catch (RuntimeException failure) {
                LOG.warnf("%s check failed: %s: %s", name, failure.getMessage(), failure.getCause());
                return HealthCheckResponse.down(name);
            }
        };
    }
}
