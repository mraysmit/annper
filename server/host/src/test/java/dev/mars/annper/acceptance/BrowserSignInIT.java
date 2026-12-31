package dev.mars.annper.acceptance;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashMap;
import java.util.Locale;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The client relays Secure cookies manually between two isolated loopback ports behind one logical origin. */
class BrowserSignInIT {
    private static final String ORIGIN = "https://workspace.example.test";
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Test
    @Timeout(120)
    void loginAndLogoutAcrossHosts(@TempDir Path directory) throws Exception {
        var db = PlatformDatabase.shared();
        try (var provider = new IdentityProvider(); var client = HttpClient.newHttpClient()) {
            var settings = new HashMap<>(db.settings());
            settings.put("QUARKUS_OIDC_TENANT_ENABLED", "true");
            settings.put("QUARKUS_OIDC_AUTH_SERVER_URL", provider.issuer);
            settings.put("QUARKUS_OIDC_CLIENT_ID", "annper");
            settings.put("QUARKUS_OIDC_CREDENTIALS_SECRET", provider.secret);
            settings.put("QUARKUS_OIDC_TOKEN_STATE_MANAGER_ENCRYPTION_SECRET", UUID.randomUUID().toString());
            settings.put("ANNPER_SESSION_ORIGIN", ORIGIN);
            settings.put("ANNPER_SESSION_IDLE", "PT5M");
            settings.put("ANNPER_SESSION_ABSOLUTE", "PT30M");
            settings.put("ANNPER_ADMINISTRATORS", "east,other");
            try (var first = new Program("host", directory, settings);
                    var second = new Program("host", directory, settings)) {
                String a = first.awaitAddress();
                String b = second.awaitAddress();
                var redirect = send(client, a + "/auth/login", null);
                assertEquals(302, redirect.statusCode());
                var target = URI.create(redirect.headers().firstValue("location").orElseThrow());
                assertTrue(target.toString().startsWith(provider.issuer + "/authorize?"));
                var query = IdentityProvider.parameters(target.getRawQuery());
                assertEquals("S256", query.get("code_challenge_method"));
                assertEquals("code", query.get("response_type"));
                assertTrue(query.containsKey("nonce"));
                String state = cookie(redirect, "q_auth");
                String code = provider.approve(query);
                var mismatched = send(client, a + "/auth/login?code=" + code + "&state=invalid", state);
                assertTrue(mismatched.statusCode() == 401 || mismatched.statusCode() == 302);
                assertEquals("0", db.query("select count(*) from web_session"));
                var callback = send(client, a + "/auth/login?code=" + code + "&state=" + query.get("state"), state);
                assertEquals(302, callback.statusCode());
                String session = cookie(callback, "q_session");
                assertTrue(session.matches("q_session=[A-Za-z0-9_-]{43}"));
                assertEquals("1", db.query("""
                        select count(*) from web_session where length(encrypted_state) > 100
                        and encrypted_state not like '%private-provider-token%'
                        and array_length(string_to_array(encrypted_state, '.'), 1) = 5
                        """));
                var accepted = send(client, b + "/auth/login", session);
                assertEquals(303, accepted.statusCode());
                assertEquals("/workspace/", URI.create(accepted.headers().firstValue("location").orElseThrow()).getPath());
                checkPublishedAccess(db, client, a, b, session);
                checkChangeHeaders(db, client, b, session);
                checkIdleDeadline(db, client, a, b, session);
                assertEquals(403, logout(client, b, session, "https://foreign.example.test", ORIGIN + "/", true));
                assertEquals(403, logout(client, b, session, ORIGIN, null, true));
                assertEquals(403, logout(client, b, session, ORIGIN, ORIGIN + ".foreign.example.test/", true));
                assertEquals(403, logout(client, b, session, ORIGIN, ORIGIN + "/", false));
                assertEquals(403, logout(client, b, session, ORIGIN, "not a URL", true));
                assertEquals(204, logout(client, b, session, ORIGIN, ORIGIN + "/workspace/", true));
                assertEquals("0", db.query("select count(*) from web_session"));
                readSession(client, a, session, 401);
                var denied = send(client, a + "/auth/login", session);
                assertTrue(denied.statusCode() == 401 || denied.statusCode() == 302);
                var challenge = send(client, a + "/auth/login", null);
                var params = IdentityProvider.parameters(URI.create(challenge.headers()
                        .firstValue("location").orElseThrow()).getRawQuery());
                String badCode = provider.approve(params, "x".repeat(256));
                var invalid = send(client, a + "/auth/login?code=" + badCode + "&state=" + params.get("state"),
                        cookie(challenge, "q_auth"));
                var invalidSession = cookie(invalid, "q_session");
                assertEquals(401, send(client, a + "/auth/login", invalidSession).statusCode());
                readSession(client, b, invalidSession, 401);
                assertEquals("0", db.query("select count(*) from web_session where subject_digest is not null"));
                for (String value : new String[] {provider.secret, "private-provider-token", session.substring(10), code}) {
                    assertFalse(first.output().contains(value));
                    assertFalse(second.output().contains(value));
                }
            }
        }
    }

    private static void checkIdleDeadline(PlatformDatabase db, HttpClient client, String a, String b, String session)
            throws Exception {
        // Shorten the deadline directly so a renewal is observable without relying on request timing.
        String deadline = "select expires_at from web_session";
        db.query("update web_session set expires_at = now() + interval '2 minutes'");
        String before = db.query(deadline);
        String version = db.query("select digest from definition_version where application='ops' and version=1");
        readSession(client, a, session, 200);
        assertEquals(200, send(client, b + "/api/v1/studio", session).statusCode());
        // This older published fixture has no layout, so its inbox is unavailable.
        assertEquals(403, send(client, b + "/api/v1/messages?definitionVersion=" + version, session).statusCode());
        assertEquals(before, db.query(deadline));

        var activity = HttpRequest.newBuilder(URI.create(b + "/api/v1/session")).timeout(Duration.ofSeconds(12))
                .header("Cookie", session).header("X-Annper-Activity", "input");
        var valid = activity.copy().header("Referer", ORIGIN + "/");
        for (var request : new HttpRequest.Builder[] {
                activity, activity.copy().header("Referer", ORIGIN + ".foreign.example.test/"),
                valid.copy().header("Origin", "https://foreign.example.test"),
                valid.copy().header("Referer", ORIGIN + "/"),
                valid.copy().header("X-Annper-Activity", "input")}) {
            assertEquals(200, client.send(request.build(), HttpResponse.BodyHandlers.discarding()).statusCode());
        }
        assertEquals(before, db.query(deadline));
        assertEquals(200, client.send(valid.build(), HttpResponse.BodyHandlers.discarding()).statusCode());
        assertEquals("t", db.query("select expires_at > now() + interval '4 minutes' from web_session"));
        String renewed = db.query(deadline);
        readSession(client, a, session, 200);
        assertEquals(renewed, db.query(deadline));
    }

    private static void checkChangeHeaders(PlatformDatabase db, HttpClient client, String host, String session) throws Exception {
        // The control request passes the guard and fails command validation before writing.
        var post = HttpRequest.newBuilder(URI.create(host + "/api/v1/studio"))
                .timeout(Duration.ofSeconds(12)).header("Cookie", session)
                .header("X-Annper-Activity", "input")
                .header("Content-Type", "application/json").header("X-Annper-CSRF", "change")
                .POST(HttpRequest.BodyPublishers.ofString("{}"));
        var valid = post.copy().header("Origin", ORIGIN).header("Referer", ORIGIN + "/");
        assertEquals(422, client.send(valid.build(), HttpResponse.BodyHandlers.discarding()).statusCode());
        String before = db.query("select expires_at from web_session");
        for (var request : new HttpRequest.Builder[] {
                post.copy().header("Referer", ORIGIN + "/"),
                post.copy().header("Origin", ORIGIN),
                valid.copy().setHeader("Origin", ORIGIN + ".foreign.example.test"),
                valid.copy().setHeader("Referer", ORIGIN + ".foreign.example.test/"),
                valid.copy().header("Origin", ORIGIN),
                valid.copy().header("Referer", ORIGIN + "/"),
                valid.copy().header("X-Annper-CSRF", "change")}) {
            var response = client.send(request.build(), HttpResponse.BodyHandlers.ofString());
            assertEquals(403, response.statusCode());
            assertEquals("access-denied", JSON.readTree(response.body()).path("code").asString());
        }
        assertEquals(before, db.query("select expires_at from web_session"));
    }

    private static void checkPublishedAccess(PlatformDatabase db, HttpClient client, String a, String b, String cookie)
            throws Exception {
        readSession(client, a, null, 401);
        readSession(client, a, cookie, 403);
        String fixture = Files.readString(Path.of("src/test/resources/published-ops.json"));
        db.query("""
                insert into publication values ('ops', 1, 2);
                with versions(n, body) as (values (1, $json$%s$json$), (2, $json$%s$json$))
                insert into definition_version(application, version, digest, content, created_by, correlation_id)
                select 'ops', n, encode(sha256(convert_to(body, 'UTF8')), 'hex'), body, 'test', gen_random_uuid()
                from versions;
                insert into definition_state values ('ops', 1, 'PUBLISHED'), ('ops', 2, 'APPROVED')
                """.formatted(fixture, fixture.replace("\"east\",\"active\":true", "\"east\",\"active\":false")));
        var digest = db.query("select digest from definition_version where application='ops' and version=1");
        String expected = """
                {"subject":"east","locale":"en-GB","applications":[{"id":"ops","definitionVersion":"%s",
                 "revision":"1","screens":[{"id":"orders","options":["Refresh"]}]}]}
                """.formatted(digest);
        assertEquals(JSON.readTree(expected), readSession(client, a, cookie, 200));
        String bound = db.query("select subject_digest from web_session");
        db.query("update web_session set subject_digest=repeat('0',64)");
        readSession(client, b, cookie, 401);
        assertEquals(401, send(client, a + "/auth/login", cookie).statusCode());
        assertEquals("0".repeat(64), db.query("select subject_digest from web_session"));
        db.query("update web_session set subject_digest='" + bound + "'");
        db.query("update publication set revision=0 where application='ops'");
        readSession(client, b, cookie, 503);
        db.query("""
                update definition_state set state='SUPERSEDED' where application='ops' and version=1;
                update definition_state set state='PUBLISHED' where application='ops' and version=2;
                update publication set revision=2 where application='ops'
                """);
        readSession(client, b, cookie, 403);
        db.query("""
                update definition_state set state='SUPERSEDED' where application='ops' and version=2;
                update definition_state set state='PUBLISHED' where application='ops' and version=1;
                update publication set revision=3 where application='ops'
                """);
        assertEquals(JSON.readTree(expected.replace("\"revision\":\"1\"", "\"revision\":\"3\"")),
                readSession(client, b, cookie, 200));
        // Versions are immutable. Introduce two defective releases without changing the original.
        db.query("""
                with bad as (select replace(content,'orders-table','private-target') as body
                             from definition_version where application='ops' and version=1)
                insert into definition_version(application, version, digest, content, created_by, correlation_id)
                select 'ops', 3, repeat('0',64), content, 'test', gen_random_uuid()
                from definition_version where application='ops' and version=1
                union all
                select 'ops', 4, encode(sha256(convert_to(body,'UTF8')), 'hex'), body, 'test', gen_random_uuid() from bad;
                update definition_state set state='SUPERSEDED' where application='ops' and version=1;
                insert into definition_state values ('ops', 3, 'PUBLISHED'), ('ops', 4, 'APPROVED');
                update publication set revision=4, latest_version=4 where application='ops'
                """);
        readSession(client, a, cookie, 503);
        db.query("""
                update definition_state set state='SUPERSEDED' where application='ops' and version=3;
                update definition_state set state='PUBLISHED' where application='ops' and version=4;
                update publication set revision=5 where application='ops'
                """);
        readSession(client, b, cookie, 503);
        db.query("""
                update definition_state set state='WITHDRAWN' where application='ops' and version=4;
                update definition_state set state='PUBLISHED' where application='ops' and version=1;
                update publication set revision=6 where application='ops'
                """);
        readSession(client, a, cookie, 200);
    }

    private static JsonNode readSession(HttpClient client, String host, String cookie, int status) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(host + "/api/v1/session")).timeout(Duration.ofSeconds(12))
                .header("X-Subject", "other").header("X-Roles", "editor");
        if (cookie != null) request.header("Cookie", cookie);
        var response = client.send(request.build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(status, response.statusCode());
        assertEquals("no-store", response.headers().firstValue("Cache-Control").orElseThrow());
        var result = JSON.readTree(response.body());
        if (status != 200) {
            assertTrue(response.headers().firstValue("Content-Type").orElseThrow().startsWith("application/problem+json"));
            assertEquals(status, result.path("status").asInt());
            assertEquals(response.headers().firstValue("X-Correlation-ID").orElseThrow(), result.path("correlationId").asString());
            for (var secret : new String[] {"east", "other", "private-target", "orders-table", "ops-db"}) {
                assertFalse(response.body().contains(secret));
            }
        }
        return result;
    }

    private static String cookie(HttpResponse<Void> response, String prefix) {
        String header = response.headers().allValues("set-cookie").stream()
                .filter(value -> value.startsWith(prefix) && !value.contains("Max-Age=0;")).findFirst().orElseThrow();
        String lower = header.toLowerCase(Locale.ROOT);
        assertTrue(lower.contains("httponly") && lower.contains("secure") && lower.contains("samesite=lax"));
        return header.split(";")[0];
    }

    private static int logout(HttpClient client, String host, String cookie, String origin, String referrer,
                              boolean csrf) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(host + "/auth/logout")).timeout(Duration.ofSeconds(12))
                .POST(HttpRequest.BodyPublishers.noBody()).header("Cookie", cookie).header("Origin", origin);
        if (referrer != null) request.header("Referer", referrer);
        if (csrf) request.header("X-Annper-CSRF", "logout");
        return client.send(request.build(), HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    private static HttpResponse<Void> send(HttpClient client, String url, String cookie) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(12));
        if (cookie != null) request.header("Cookie", cookie);
        return client.send(request.build(), HttpResponse.BodyHandlers.discarding());
    }
}
