package dev.mars.annper.startup;

import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Singleton;
import org.jboss.logging.Logger;

/** Logs the settings a program starts with. Using {@link Settings} here is also what makes Quarkus check them. */
@Singleton
class Startup {
    private static final Logger LOG = Logger.getLogger(Startup.class);

    void started(@Observes StartupEvent event, Settings settings) {
        LOG.infof("Settings accepted. Platform database engine: %s", settings.store().engine());
    }
}
