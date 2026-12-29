package dev.mars.annper.adapter.store.postgres;

import com.github.dockerjava.api.model.ExposedPort;
import dev.mars.annper.adapter.store.conformance.Engine;
import dev.mars.annper.adapter.store.conformance.Stores;
import java.io.IOException;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.postgresql.ds.PGSimpleDataSource;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.MountableFile;

/** PostgreSQL in a container, at the version ADR-013 selects. */
public final class PostgresEngine implements Engine {

    private static final String UNDO_V1 = "/U1__platform_store.sql";

    private final PostgreSQLContainer server = new PostgreSQLContainer(
            System.getProperty("annper.test.postgres", "postgres:19-alpine"))
            .withCopyFileToContainer(MountableFile.forClasspathResource("db/platform-undo" + UNDO_V1), UNDO_V1);

    public PostgresEngine() {
        server.start();
        migrate(server.getDatabaseName());
    }

    @Override
    public Stores open() {
        return open(server.getDatabaseName());
    }

    @Override
    public void kill() {
        server.getDockerClient().killContainerCmd(server.getContainerId()).exec();
    }

    @Override
    public void restart() {
        server.getDockerClient().startContainerCmd(server.getContainerId()).exec();
        for (int attempt = 0; !answers(); attempt++) {
            if (attempt == 300) throw new IllegalStateException("PostgreSQL did not start again");
            pause();
        }
    }

    @Override
    public Stores restoreBackup() {
        var restored = createDatabase();
        run("pg_dump", "--format=custom", "--exclude-table-data=public.web_session",
                "--file=/tmp/backup", server.getDatabaseName());
        run("pg_restore", "--exit-on-error", "--single-transaction", "--dbname=" + restored, "/tmp/backup");
        // Flyway checks that the restored schema is the one this release expects.
        flyway(restored).validate();
        return open(restored);
    }

    @Override
    public Schema emptyDatabase() {
        var name = createDatabase();
        return new Schema() {
            @Override
            public void forward() {
                migrate(name);
            }

            @Override
            public void back() {
                run("psql", "--dbname=" + name, "--single-transaction", "--set", "ON_ERROR_STOP=1",
                        "--file", UNDO_V1);
            }

            @Override
            public Stores open() {
                return PostgresEngine.this.open(name);
            }
        };
    }

    @Override
    public void close() {
        server.stop();
    }

    DataSource source(String database) {
        var source = new PGSimpleDataSource();
        source.setServerNames(new String[] {server.getHost()});
        source.setPortNumbers(new int[] {port()});
        source.setDatabaseName(database);
        source.setUser(server.getUsername());
        source.setPassword(server.getPassword());
        return source;
    }

    public DataSource source() {
        return source(server.getDatabaseName());
    }

    private Stores open(String database) {
        var source = source(database);
        return new Stores(new PostgresReleases(source), new PostgresOperations(source), new PostgresJobs(source),
                new PostgresSessions(source));
    }

    /** Docker may choose another port when it starts the container again, so this asks each time. */
    private int port() {
        var bindings = server.getCurrentContainerInfo().getNetworkSettings().getPorts().getBindings();
        return Integer.parseInt(bindings.get(new ExposedPort(PostgreSQLContainer.POSTGRESQL_PORT))[0].getHostPortSpec());
    }

    private boolean answers() {
        try (var connection = source().getConnection()) {
            return connection.isValid(1);
        } catch (SQLException | RuntimeException notYet) {
            return false;
        }
    }

    private void migrate(String database) {
        flyway(database).migrate();
    }

    private Flyway flyway(String database) {
        return Flyway.configure().dataSource(source(database)).locations("classpath:db/platform").load();
    }

    private String createDatabase() {
        var name = "test_" + UUID.randomUUID().toString().replace("-", "");
        run("createdb", name);
        return name;
    }

    private void run(String... command) {
        try {
            var asOwner = new ArrayList<>(List.of("env", "PGUSER=" + server.getUsername()));
            asOwner.addAll(List.of(command));
            ExecResult result = server.execInContainer(asOwner.toArray(String[]::new));
            if (result.getExitCode() != 0) throw new IllegalStateException(command[0] + ": " + result.getStderr());
        } catch (IOException failure) {
            throw new IllegalStateException(failure);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(interrupted);
        }
    }

    private static void pause() {
        try {
            Thread.sleep(100);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(interrupted);
        }
    }
}
