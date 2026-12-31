package dev.mars.annper.startup;

import dev.mars.annper.adapter.provider.postgres.PostgresHub;
import io.quarkus.runtime.StartupEvent;
import jakarta.annotation.Priority;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Singleton;
import org.jboss.logging.Logger;

/** Logs the settings a program starts with. Using {@link Settings} here is also what makes Quarkus check them. */
@Singleton
class Startup {
    private static final Logger LOG = Logger.getLogger(Startup.class);

    // Resolve the singleton and check its grants before any worker timer starts.
    void started(@Observes @Priority(1) StartupEvent event, Settings settings, PostgresHub hub) {
        if (settings.business().isPresent()) hub.verify();
        LOG.infof("Settings accepted. Platform database engine: %s", settings.store().engine());
    }
}
