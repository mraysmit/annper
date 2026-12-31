package dev.mars.annper.worker;

import dev.mars.annper.authoring.StudioStore;
import dev.mars.annper.changes.HubTargets;
import dev.mars.annper.changes.OperationStore;
import dev.mars.annper.definition.ApplicationCatalogue;
import dev.mars.annper.definition.DefinitionReview;
import dev.mars.annper.query.HubQueries;
import dev.mars.annper.startup.Settings;
import io.quarkus.runtime.ShutdownEvent;
import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Singleton;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.jboss.logging.Logger;
import org.jboss.logging.MDC;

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
    private final ApplicationCatalogue catalogue;

    HubWork(OperationStore operations, StudioStore studio, HubTargets targets, HubQueries queries, Settings settings,
            ApplicationCatalogue catalogue) {
        this.operations = operations;
        this.studio = studio;
        this.targets = targets;
        this.queries = queries;
        this.settings = settings;
        this.catalogue = catalogue;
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
                long start = System.nanoTime();
                MDC.put("correlationId", op.submission().by().correlation().toString());
                MDC.put("operationId", op.id().toString());
                boolean verified = false;
                try {
                    if (targets.target(op.submission().scope()).receipt(op).isPresent()) {
                        // Delivery failure must never roll back the independent evidence of commitment.
                        if (op.outcome() != dev.mars.annper.changes.Outcome.COMMITTED)
                            operations.settle(op.id(), dev.mars.annper.changes.Outcome.COMMITTED);
                        verified = true;
                        operations.deliver(op.id());
                        LOG.info("Receipt verified and refresh delivered");
                    } else if (!escalate(op.id(), false)) {
                        LOG.info("Receipt not yet available");
                    }
                } catch (RuntimeException failure) {
                    LOG.warnf("Receipt or delivery failed for operation %s (%s)", op.id(), failure.getClass().getSimpleName());
                    escalate(op.id(), verified);
                } finally {
                    LOG.debugf("Receipt check took %d ms", TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start));
                    MDC.remove("operationId");
                    MDC.remove("correlationId");
                }
            }
        } catch (RuntimeException failure) {
            LOG.warnf("Cannot claim operations (%s)", failure.getClass().getSimpleName());
        }
    }

    private boolean escalate(java.util.UUID operation, boolean verified) {
        try {
            if (operations.delivery(operation) != OperationStore.Delivery.ATTENTION) return false;
            LOG.warn(verified ? "REFRESH_ATTENTION Refresh delivery needs review"
                    : "RECEIPT_ATTENTION Receipt needs review");
        } catch (RuntimeException unavailable) {
            // Keep processing the rest of this batch even if the platform cannot report claim state.
            LOG.warn("CHECK_STATE_UNAVAILABLE Cannot verify recovery status");
        }
        return true;
    }

    private void publish() {
        try {
            studio.publishDue(catalogue.provider().application(), catalogue.compilerIdentity(), (draft, published) -> {
                DefinitionReview.verify(catalogue, draft, published);
                queries.verify();
            });
        } catch (RuntimeException failure) {
            LOG.warnf("Cannot process scheduled publication (%s)", failure.getClass().getSimpleName());
        }
    }
}
