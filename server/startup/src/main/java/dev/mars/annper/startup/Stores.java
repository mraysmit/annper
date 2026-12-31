package dev.mars.annper.startup;

import dev.mars.annper.access.SessionStore;
import dev.mars.annper.adapter.store.postgres.PostgresWorkspace;
import dev.mars.annper.preferences.WorkspaceStore;
import dev.mars.annper.adapter.provider.postgres.PostgresHub;
import dev.mars.annper.adapter.store.postgres.PostgresJobs;
import dev.mars.annper.adapter.store.postgres.PostgresStudio;
import dev.mars.annper.authoring.StudioStore;
import dev.mars.annper.adapter.store.postgres.PostgresOperations;
import dev.mars.annper.changes.OperationStore;
import dev.mars.annper.adapter.store.postgres.PostgresReleases;
import dev.mars.annper.adapter.store.postgres.PostgresSessions;
import dev.mars.annper.jobs.JobStore;
import dev.mars.annper.release.ReleaseStore;
import jakarta.enterprise.inject.Produces;
import jakarta.inject.Singleton;
import javax.sql.DataSource;
import java.util.HashMap;
import java.util.Map;
import org.postgresql.ds.PGSimpleDataSource;

/** Chooses the platform store adapter for the engine in {@link Settings}. */
class Stores {
    @Produces
    @Singleton
    WorkspaceStore workspace(DataSource source) {
        return new PostgresWorkspace(source);
    }

    @Produces
    @Singleton
    StudioStore studio(DataSource source, Settings settings) {
        return new PostgresStudio(source, settings.administrators().orElse(java.util.Set.of()));
    }
    @Produces
    @Singleton
    PostgresHub business(Settings settings) {
        var sources = new HashMap<String, DataSource>();
        settings.business().ifPresent(config -> {
            if (config.url().equals(settings.store().url()) || config.url().contains("?")
                    || !config.url().matches("jdbc:postgresql://[a-zA-Z0-9.:-]+/[a-zA-Z0-9_-]+")) {
                throw new IllegalArgumentException("Use an isolated business database URL without parameters");
            }
            Map.of("eu_editor", config.editor(), "eu_reader", config.eu(), "uk_reader", config.uk())
                    .forEach((name, password) -> {
                        var source = new PGSimpleDataSource();
                        source.setURL(config.url());
                        source.setUser(name);
                        source.setPassword(password);
                        source.setConnectTimeout(5);
                        source.setSocketTimeout(30);
                        sources.put(name, source);
                    });
        });
        return new PostgresHub(sources, settings.inventory(), settings.extended());
    }
    @Produces
    @Singleton
    OperationStore operations(DataSource source) {
        return new PostgresOperations(source);
    }

    @Produces
    @Singleton
    ReleaseStore releases(Settings settings, DataSource source) {
        return switch (settings.store().engine()) {
            case POSTGRESQL -> new PostgresReleases(source);
        };
    }

    @Produces
    @Singleton
    SessionStore sessions(Settings settings, DataSource source) {
        return switch (settings.store().engine()) {
            case POSTGRESQL -> new PostgresSessions(source);
        };
    }

    @Produces
    @Singleton
    JobStore jobs(Settings settings, DataSource source) {
        return switch (settings.store().engine()) {
            case POSTGRESQL -> new PostgresJobs(source);
        };
    }
}
