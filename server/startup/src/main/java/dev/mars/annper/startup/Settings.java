package dev.mars.annper.startup;

import io.smallrye.config.ConfigMapping;
import java.time.Duration;
import java.util.Optional;

/**
 * The deployment settings of the web server and the worker. Each program checks all of them before it does any work.
 *
 * <p>A setting comes from the first place that supplies it: a Java system property, an environment variable, then
 * {@code config/application.properties} (D-025). An invalid value stops the program. It never falls back to the next place.
 */
@ConfigMapping(prefix = "annper")
public interface Settings {

    /** The platform's own database: definition versions, publication state, operation records and jobs. */
    Store store();

    /** Opt-in catalogue for a separate development store with warehouse stock. */
    @io.smallrye.config.WithDefault("false")
    boolean inventory();

    /** Separate development catalogue including inventory, regional views and customer products. */
    @io.smallrye.config.WithDefault("false")
    boolean extended();

    Optional<Session> session();

    Studio studio();
    interface Studio {
        /** Synthetic Studio preview is opt-in for development hosts. */
        @io.smallrye.config.WithDefault("false")
        boolean preview();
    }

    /** Per host, keyed by the network peer that opened the connection. */
    Requests requests();
    interface Requests {
        @io.smallrye.config.WithDefault("120")
        int perSecond();
        @io.smallrye.config.WithDefault("256")
        int burst();
        @io.smallrye.config.WithDefault("64")
        int concurrency();
    }

    Optional<Business> business();
    interface Business {
        String url();
        Optional<String> editor();
        Optional<String> eu();
        Optional<String> uk();
        Optional<String> receipt();
    }

    Optional<java.util.Set<String>> administrators();

    interface Session {
        String origin();
        Duration idle();
        Duration absolute();
    }

    interface Store {
        Engine engine();

        /** The JDBC address, such as {@code jdbc:postgresql://localhost:5432/annper}. Never put a password in it. */
        String url();

        String username();

        String password();
    }

    /** The database engines annper has an adapter for. */
    enum Engine { POSTGRESQL }
}
