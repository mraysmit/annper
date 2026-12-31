package dev.mars.annper.acceptance;

import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.testcontainers.images.builder.Transferable;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** An empty PostgreSQL server for the platform's own data. */
final class PlatformDatabase implements AutoCloseable {

    static final String PASSWORD = "a-password-that-must-stay-private";

    private static PlatformDatabase shared;

    private final PostgreSQLContainer server = new PostgreSQLContainer(
            System.getProperty("annper.test.postgres", "postgres:19-alpine"))
            .withDatabaseName("annper").withUsername("annper").withPassword(PASSWORD);
    private final int port;

    PlatformDatabase() throws IOException {
        // A fixed port, so that a program finds the server again after a restart.
        try (var free = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            port = free.getLocalPort();
        }
        server.setPortBindings(List.of("127.0.0.1:" + port + ":" + PostgreSQLContainer.POSTGRESQL_PORT));
        server.start();
    }

    /** One server for the tests that only need a working database. Testcontainers removes it when the tests end. */
    static synchronized PlatformDatabase shared() throws IOException {
        if (shared == null) shared = new PlatformDatabase();
        return shared;
    }

    /** The environment variables that connect a program to this server. */
    Map<String, String> settings() {
        return settings(port);
    }

    static Map<String, String> settings(int port) {
        return Map.of("ANNPER_STORE_ENGINE", "postgresql", "ANNPER_STORE_URL", "jdbc:postgresql://127.0.0.1:" + port + "/annper",
                "ANNPER_STORE_USERNAME", "annper", "ANNPER_STORE_PASSWORD", PASSWORD);
    }

    static Map<String, String> with(Map<String, String> settings, String name, String value) {
        var changed = new HashMap<>(settings);
        changed.put(name, value);
        return changed;
    }

    static Map<String, String> without(Map<String, String> settings, String name) {
        var changed = new HashMap<>(settings);
        changed.remove(name);
        return changed;
    }

    void kill() {
        server.getDockerClient().killContainerCmd(server.getContainerId()).exec();
    }

    void restart() {
        server.getDockerClient().startContainerCmd(server.getContainerId()).exec();
    }

    void enableTls(String certificate, String key) throws IOException, InterruptedException {
        server.copyFileToContainer(Transferable.of(certificate), "/tmp/server.crt");
        server.copyFileToContainer(Transferable.of(key, 0600), "/tmp/server.key");
        var permissions = server.execInContainer("chown", "postgres:postgres", "/tmp/server.key");
        if (permissions.getExitCode() != 0) throw new IllegalStateException(permissions.getStderr());
        query("alter system set ssl_cert_file='/tmp/server.crt'");
        query("alter system set ssl_key_file='/tmp/server.key'");
        query("alter system set ssl='on'");
        query("select pg_reload_conf()");
        long deadline = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(10);
        while (!query("show ssl").equals("on")) {
            if (System.nanoTime() > deadline) throw new IllegalStateException("PostgreSQL did not enable TLS");
            Thread.sleep(100);
        }
    }

    /** Runs one query inside the server and returns the text of its result. */
    String query(String sql) throws IOException, InterruptedException {
        var result = server.execInContainer("psql", "-U", "annper", "-d", "annper", "-v", "ON_ERROR_STOP=1", "-tAc", sql);
        if (result.getExitCode() != 0) throw new IllegalStateException(result.getStderr());
        return result.getStdout().strip();
    }

    @Override
    public void close() {
        server.stop();
    }
}
