package dev.mars.annper.startup;

import dev.mars.annper.adapter.store.postgres.PostgresJobs;
import dev.mars.annper.jobs.JobStore;
import jakarta.enterprise.inject.Produces;
import jakarta.inject.Singleton;
import javax.sql.DataSource;

/** Chooses the platform store adapter for the engine in {@link Settings}. */
class Stores {

    @Produces
    @Singleton
    JobStore jobs(Settings settings, DataSource source) {
        return switch (settings.store().engine()) {
            case POSTGRESQL -> new PostgresJobs(source);
        };
    }
}
