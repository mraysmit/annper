package dev.mars.annper.startup;

import io.smallrye.config.ConfigSourceInterceptor;
import io.smallrye.config.ConfigSourceInterceptorContext;
import io.smallrye.config.ConfigValue;
import io.smallrye.config.Priorities;
import jakarta.annotation.Priority;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/** Runs after expression expansion, before Quarkus can open a connection for startup migration. */
@Priority(Priorities.APPLICATION)
public final class DatabaseUrls implements ConfigSourceInterceptor {
    private static final Pattern URL = Pattern.compile(
            "jdbc:postgresql://([a-zA-Z0-9.-]+|\\[::1])(?::([0-9]{1,5}))?/([a-zA-Z0-9_-]+)"
                    + "(\\?sslmode=verify-full(?:&sslrootcert=[a-zA-Z0-9_./:-]+)?)?");
    private static final Set<String> LOCAL = Set.of("localhost", "127.0.0.1", "[::1]");
    private static final String DRIVER_OPTIONS = "quarkus.datasource.jdbc.additional-jdbc-properties.";

    @Override
    public ConfigValue getValue(ConfigSourceInterceptorContext context, String name) {
        var value = context.proceed(name);
        if (value == null || value.hasProblems() || value.getValue() == null || value.getValue().isEmpty()) return value;
        // Augmentation reads the unexpanded property. The required deployment value is checked independently.
        if ("quarkus.datasource.jdbc.url".equals(name) && "${annper.store.url}".equals(value.getValue())) return value;
        switch (name) {
            case "annper.store.url", "annper.business.url" -> endpoint(value.getValue());
            case "quarkus.datasource.jdbc.url", "quarkus.flyway.jdbc-url" -> {
                endpoint(value.getValue());
                var configured = context.proceed("annper.store.url");
                if (configured != null && !value.getValue().equals(configured.getValue()))
                    throw new IllegalArgumentException("Configure the platform database through annper.store.url");
            }
        }
        if (name.startsWith(DRIVER_OPTIONS)) {
            String key = name.substring(DRIVER_OPTIONS.length()).replace("\"", "").toLowerCase(Locale.ROOT);
            if (key.startsWith("ssl") || Set.of("pghost", "pgport", "pgdbname", "socketfactory", "service").contains(key))
                throw new IllegalArgumentException("Database routing and TLS options belong in annper.store.url");
        }
        return value;
    }

    static boolean sameDatabase(String store, String business) {
        return endpoint(store).equals(endpoint(business));
    }

    private static String endpoint(String value) {
        var address = URL.matcher(value);
        if (!address.matches())
            throw new IllegalArgumentException("Invalid PostgreSQL URL. Only sslmode=verify-full and sslrootcert are allowed");
        String host = address.group(1).toLowerCase(Locale.ROOT);
        int port = address.group(2) == null ? 5432 : Integer.parseInt(address.group(2));
        if (port < 1 || port > 65535) throw new IllegalArgumentException("Invalid PostgreSQL port");
        if (LOCAL.contains(host)) host = "localhost";
        else if (address.group(4) == null)
            throw new IllegalArgumentException("Remote PostgreSQL requires sslmode=verify-full");
        return host + ":" + port + "/" + address.group(3);
    }
}
