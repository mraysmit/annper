package dev.mars.annper.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dev.mars.annper.definition.OperationsHub;
import dev.mars.annper.adapter.store.postgres.PostgresReleases;
import dev.mars.annper.changes.ChangeSet;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.RequestContext;
import dev.mars.annper.values.SubjectId;
import io.quarkus.security.runtime.QuarkusSecurityIdentity;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.microprofile.jwt.JsonWebToken;
import org.postgresql.ds.PGSimpleDataSource;

/** Install the reviewed definition for the browser test through the same admission and store code. */
public final class PublicationChecks {
    private PublicationChecks() {}

    public static void publish(Map<String, String> settings, String subject) throws Exception {
        var source = new PGSimpleDataSource();
        source.setURL(settings.get("ANNPER_STORE_URL"));
        source.setUser(settings.get("ANNPER_STORE_USERNAME"));
        source.setPassword(settings.get("ANNPER_STORE_PASSWORD"));
        var store = new PostgresReleases(source);
        var catalogue = new OperationsHub().catalogue();
        var app = catalogue.provider().application();
        var releases = new DefinitionReleases(catalogue, store);
        var author = new RequestContext(new SubjectId("maker"), CorrelationId.create());
        var reviewer = new RequestContext(new SubjectId("checker"), CorrelationId.create());
        String draft = Files.readString(Path.of("src/test/resources/published-ops.json"))
                .replace("\"east\"", "\"" + subject + "\"")
                .replace("\"Edit\":true", "\"Edit\":true,\"Save\":true")
                .replace("[\"Edit\"]", "[\"Edit\",\"Save\"]");
        var compiled = releases.compile(draft);
        var digest = compiled.digest();
        assertThrows(IllegalArgumentException.class, () -> releases.storeApproved(
                draft.replace("\"Refresh\":true", "\"Refresh\":false"), digest, author));
        assertTrue(store.publication(app).versions().isEmpty());
        var version = releases.storeApproved(draft, digest, author);
        assertEquals(compiled.content(), version.content());
        assertEquals(digest, version.digest());
        assertThrows(IllegalArgumentException.class,
                () -> releases.publish(version.number(), Digest.of("wrong"), 0, "Invalid", reviewer));
        var incompatible = new DefinitionReleases(PublishedDefinitionTest.withoutReceipt(catalogue), store);
        assertThrows(IllegalArgumentException.class,
                () -> incompatible.publish(version.number(), digest, 0, "Capability lost", reviewer));
        assertTrue(store.published(app).isEmpty());
        assertTrue(releases.publish(version.number(), digest, 0, "Browser rehearsal", reviewer));
        assertFalse(releases.publish(version.number(), digest, 0, "Stale", reviewer));
        assertEquals(digest, store.published(app).orElseThrow().definition().digest());
        var access = new PublishedAccess();
        access.binding = id -> id.value().equals(subject) || id.value().equals("other");
        access.releases = store;
        access.catalogue = catalogue;
        access.identity = QuarkusSecurityIdentity.builder().setPrincipal(new Principal(subject, "UK")).build();
        assertEquals("UK", access.authorizeRead(app, digest, "orders", Set.of("id"), Set.of()).region());
        assertThrows(SecurityException.class, () -> access.authorizeRead(new ApplicationId("risk"), digest,
                "orders", Set.of("id"), Set.of()));
        assertThrows(SecurityException.class, () -> access.authorizeRead(app, Digest.of("stale"),
                "orders", Set.of("id"), Set.of()));
        assertThrows(SecurityException.class, () -> access.authorizeRead(app, digest,
                "customers", Set.of("id"), Set.of("creditLimit")));
        var update = new ChangeSet.Edit(ChangeSet.Action.UPDATE, 51, 3, Map.of("owner", "Receiving"));
        assertThrows(SecurityException.class, () -> access.authorizeChanges(app, digest, "orders", List.of(update)));
        access.identity = QuarkusSecurityIdentity.builder().setPrincipal(new Principal("other", "EU")).build();
        assertEquals("EU", access.authorizeChanges(app, digest, "orders", List.of(update)).partition());
        var move = new ChangeSet.Edit(ChangeSet.Action.UPDATE, 52, 1, Map.of("region", "UK"));
        assertThrows(SecurityException.class, () -> access.authorizeChanges(app, digest, "orders", List.of(update, move)));
        access.identity = QuarkusSecurityIdentity.builder().setPrincipal(new Principal("other", null)).build();
        assertThrows(SecurityException.class, () -> access.authorizeRead(app, digest, "orders", Set.of("id"), Set.of()));
    }

    private record Principal(String subject, String region) implements JsonWebToken {
        @Override public String getName() { return "irrelevant-login-name"; }
        @Override public Set<String> getClaimNames() { return Set.of("sub", "region"); }
        @Override @SuppressWarnings("unchecked")
        public <T> T getClaim(String name) {
            return (T) switch (name) {
                case "sub" -> subject;
                case "region" -> region;
                default -> null;
            };
        }
    }
}
