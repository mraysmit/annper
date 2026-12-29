package dev.mars.annper.worker;

import dev.mars.annper.authoring.StudioStore;
import dev.mars.annper.changes.HubTargets;
import dev.mars.annper.changes.OperationStore;
import dev.mars.annper.query.HubQueries;
import dev.mars.annper.startup.Settings;
import dev.mars.annper.values.ApplicationId;
import io.quarkus.runtime.ShutdownEvent;
import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Singleton;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.jboss.logging.Logger;

/** Database-backed work continues independently of browser sessions and the heartbeat. */
@Singleton
class HubWork {
    private static final Logger LOG = Logger.getLogger(HubWork.class);
    private final java.util.concurrent.ScheduledExecutorService timer = Executors.newScheduledThreadPool(2);
    private final OperationStore operations;
    private final StudioStore studio;
    private final HubTargets targets;
    private final HubQueries queries;
    private final Settings settings;

    HubWork(OperationStore operations, StudioStore studio, HubTargets targets, HubQueries queries, Settings settings) {
        this.operations = operations;
        this.studio = studio;
        this.targets = targets;
        this.queries = queries;
        this.settings = settings;
    }

    void start(@Observes StartupEvent event) {
        if (settings.business().isEmpty()) return;
        timer.scheduleWithFixedDelay(this::recover, 0, 2, TimeUnit.SECONDS);
        timer.scheduleWithFixedDelay(this::publish, 0, 2, TimeUnit.SECONDS);
    }

    void stop(@Observes ShutdownEvent event) { timer.shutdownNow(); }

    private void recover() {
        try {
            for (var op : operations.claimChecks()) {
                try {
                    if (targets.target(op.submission().scope()).receipt(op).isPresent()) {
                        // Delivery failure must never roll back the independent evidence of commitment.
                        if (op.outcome() != dev.mars.annper.changes.Outcome.COMMITTED)
                            operations.settle(op.id(), dev.mars.annper.changes.Outcome.COMMITTED);
                        operations.deliver(op.id());
                    } else if (operations.delivery(op.id()) == OperationStore.Delivery.ATTENTION) {
                        LOG.warnf("Receipt needs review for operation %s",op.id());
                    }
                } catch (RuntimeException failure) {
                    LOG.warnf("Receipt or delivery failed for operation %s (%s)", op.id(), failure.getClass().getSimpleName());
                }
            }
        } catch (RuntimeException failure) {
            LOG.warnf("Cannot claim operations (%s)", failure.getClass().getSimpleName());
        }
    }

    private void publish() {
        try {
            studio.publishDue(new ApplicationId("ops"), queries::verify);
        } catch (RuntimeException failure) {
            LOG.warnf("Cannot process scheduled publication (%s)", failure.getClass().getSimpleName());
        }
    }
}
