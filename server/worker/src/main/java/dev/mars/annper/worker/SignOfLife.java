package dev.mars.annper.worker;

import dev.mars.annper.jobs.JobStore;
import io.quarkus.runtime.ShutdownEvent;
import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Singleton;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.jboss.logging.Logger;

/** Records in the platform database that this worker is running. The worker has no port, so nobody can ask it. */
@Singleton
class SignOfLife {
    private static final Logger LOG = Logger.getLogger(SignOfLife.class);
    /** The web server reports the workers as down after 30 seconds without a sign. */
    private static final int INTERVAL_SECONDS = 10;

    private final UUID worker = UUID.randomUUID();
    private final ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor();
    private final JobStore jobs;

    SignOfLife(JobStore jobs) {
        this.jobs = jobs;
    }

    void start(@Observes StartupEvent event) {
        LOG.infof("Worker %s started", worker);
        timer.scheduleWithFixedDelay(this::record, 0, INTERVAL_SECONDS, TimeUnit.SECONDS);
    }

    void stop(@Observes ShutdownEvent event) {
        timer.shutdownNow();
    }

    private void record() {
        try {
            jobs.workerSeen(worker);
        } catch (RuntimeException failure) {
            // An exception would end the schedule. The worker keeps trying until the database is back.
            LOG.warnf("Could not record a sign of life: %s: %s", failure.getMessage(), failure.getCause());
        }
    }
}
