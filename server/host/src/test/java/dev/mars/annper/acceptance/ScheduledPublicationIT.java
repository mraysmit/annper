package dev.mars.annper.acceptance;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import dev.mars.annper.adapter.store.postgres.PostgresReleases;
import dev.mars.annper.adapter.store.postgres.PostgresStudio;
import dev.mars.annper.authoring.StudioStore;
import dev.mars.annper.definition.HubSchema;
import dev.mars.annper.definition.OperationsHub;
import dev.mars.annper.definition.PolicyDraft;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.RequestContext;
import dev.mars.annper.values.SubjectId;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.postgresql.ds.PGSimpleDataSource;
import tools.jackson.databind.node.ObjectNode;

/** Exercise the packaged worker with schedules prepared before the current host's checks. */
class ScheduledPublicationIT {
    private static final ApplicationId APP = new ApplicationId("ops");
    private static final RequestContext AUTHOR = by("author");
    private static final Set<String> AREAS = Set.of("LAYOUT", "SECURITY");

    @Test
    void rechecksCatalogueContentEffectiveAccessAndReviewerBeforeActivating(@TempDir Path root) throws Exception {
        try (var platform = new PlatformDatabase(); var business = new PlatformDatabase()) {
            var env = new HashMap<>(platform.settings());
            env.put("ANNPER_ADMINISTRATORS", "first,second");
            env.put("ANNPER_INVENTORY", "true");
            env.put("ANNPER_BUSINESS_URL", business.settings().get("ANNPER_STORE_URL"));
            String password = UUID.randomUUID().toString();
            env.put("ANNPER_BUSINESS_RECEIPT", password);
            business.query("create role eu_editor login; create role eu_reader login; create role uk_reader login; "
                    + "create role ops_worker login password '" + password + "'");
            business.query(Files.readString(Path.of("../adapters/src/main/resources/db/business/V1__provider_receipts.sql")));
            for (String name : List.of("operations_hub", "inventory")) {
                business.query(Files.readString(Path.of("../adapters/src/test/resources/provider/" + name + ".sql")));
            }

            try (var worker = new Program("worker", root, env)) {
                worker.awaitLog("annper-worker 0.1.0-SNAPSHOT on JVM");
                var source = new PGSimpleDataSource();
                source.setURL(env.get("ANNPER_STORE_URL"));
                source.setUser(env.get("ANNPER_STORE_USERNAME"));
                source.setPassword(env.get("ANNPER_STORE_PASSWORD"));
                var studio = new PostgresStudio(source, Set.of("first", "second"));
                var releases = new PostgresReleases(source);
                platform.query("""
                        insert into studio_grant values ('author','CONFIGURATOR','first','second'),
                          ('layout','REVIEW_LAYOUT','first','second'), ('security','REVIEW_SECURITY','first','second')
                        """);
                var inventory = OperationsHub.catalogue(true, false);
                var base = OperationsHub.catalogue(false, false);
                var metadata = HubSchema.template(inventory);
                var user = ((ObjectNode) metadata.path("policy")).putArray("users").addObject()
                        .put("subject", "operator").put("active", true).put("preferred", true);
                user.putArray("roles").addObject().put("application", "ops").put("id", "editor");
                user.putArray("overrides");
                var options = (ObjectNode) metadata.at("/policy/screens/0/options");
                options.put("Save", false);
                String active = PolicyDraft.compileBundle(inventory, metadata.toString()).content();
                releases.add(APP, active, AUTHOR);
                assertTrue(releases.save(releases.publication(APP).publish(1), "Initial", AUTHOR));
                options.put("Save", true);
                String candidate = PolicyDraft.compileBundle(inventory, metadata.toString()).content();
                String incompatible = PolicyDraft.compileBundle(base, HubSchema.template(base).toString()).content();
                String compiler = inventory.compilerIdentity();
                schedule(studio, candidate, AREAS, base.compilerIdentity());
                expectResult(platform, studio, active, "scheduleCancelled");
                assertEquals("Catalogue or compiler changed", studio.run(APP, AUTHOR, tx -> tx.history().getFirst().reason()));
                schedule(studio, incompatible, AREAS, compiler);
                expectResult(platform, studio, active, "scheduleCancelled");
                schedule(studio, candidate, Set.of("LAYOUT"), compiler);
                expectResult(platform, studio, active, "scheduleCancelled");
                schedule(studio, candidate, AREAS, compiler);
                platform.query("delete from studio_grant where subject='security'");
                expectResult(platform, studio, active, "scheduleCancelled");
                platform.query("insert into studio_grant values ('security','REVIEW_SECURITY','first','second')");
                schedule(studio, candidate, AREAS, compiler);
                expectResult(platform, studio, candidate, "scheduledPublication");
                assertEquals(2, releases.published(APP).orElseThrow().definition().number());
            }
        }
    }

    private static RequestContext by(String subject) {
        return new RequestContext(new SubjectId(subject), CorrelationId.create());
    }

    private static void schedule(StudioStore studio, String content, Set<String> areas, String compiler) {
        studio.run(APP, AUTHOR, tx -> {
            tx.replace(content, areas, Set.of("author"));
            return null;
        });
        for (String area : areas) {
            studio.run(APP, by(area.toLowerCase(java.util.Locale.ROOT)), tx -> {
                tx.review(area, "Reviewed");
                return null;
            });
        }
        studio.run(APP, AUTHOR, tx -> {
            tx.schedule(Instant.now().plusSeconds(60), "Publish", compiler);
            return null;
        });
    }

    private static void expectResult(PlatformDatabase db, StudioStore studio, String content, String event) throws Exception {
        db.query("update studio_schedule set due_at=now() where application='ops'");
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (studio.run(APP, AUTHOR, tx -> tx.scheduledAt() != null)) {
            if (System.nanoTime() > deadline) fail("Worker did not process the due schedule");
            Thread.sleep(200);
        }
        studio.run(APP, AUTHOR, tx -> {
            assertEquals(event, tx.history().getFirst().action());
            assertEquals(content, tx.published());
            if (event.equals("scheduleCancelled")) assertTrue(tx.draft().reviews().isEmpty());
            return null;
        });
    }
}
