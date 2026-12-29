package dev.mars.annper.acceptance;

import static org.junit.jupiter.api.Assertions.*;

import com.microsoft.playwright.Page;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.sql.DriverManager;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import java.util.stream.IntStream;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

/** Opt in with -Dit.test=InteractiveChangeProfile. Run alone, outside the parallel integration suite. */
class InteractiveChangeProfile {
    private static final int SESSIONS = 50, WRITERS = 10, SIZE = 100, ROUNDS = 10;
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String ORDERS = "/api/v1/hub/orders/";
    private record Sample(int round, boolean write, long micros, UUID correlation, UUID operation) {}

    @Test
    @Timeout(600)
    void publishedOrderChanges(@TempDir Path root) throws Exception {
        new HubJourneyIT().exercise(root, HubJourneyIT.Profile.CHANGES);
    }

    static List<String> editors() {
        return IntStream.range(0, SESSIONS).mapToObj(i -> "editor" + i).toList();
    }

    static void measure(String origin, Path certificate, String password, PlatformDatabase platform,
                        PlatformDatabase business, Program host, Function<String, Page> login) throws Exception {
        var trust = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        trust.init(KeyStore.getInstance(certificate.toFile(), password.toCharArray()));
        var tls = SSLContext.getInstance("TLS");
        tls.init(null, trust.getTrustManagers(), null);
        var cookies = new ArrayList<String>();
        String digest = platform.query("select digest from definition_version where application='ops' and version=1");
        assertTrue(digest.matches("[0-9a-f]{64}"));
        // Admission blocks overlapping writes by one subject. Each session has its own editor.
        // Close the pages so that UI polling cannot add unmeasured requests during the timed rounds.
        for (String editor : editors()) {
            var page = login.apply(editor);
            try {
                page.getByText("Harbour Mill").first().waitFor();
                var session = page.context().cookies(origin).stream().filter(c -> c.name.equals("q_session"))
                        .findFirst().orElseThrow();
                assertTrue(session.secure && session.httpOnly);
                cookies.add("q_session=" + session.value);
            } finally { page.close(); }
        }
        assertEquals(SESSIONS, new HashSet<>(cookies).size());
        business.query("""
                insert into ops.orders(id,partition_id,version,updated_by,updated_at,customer,product,order_date,amount,owner)
                overriding system value
                select n,'EU',1,'seed',now(),41,1,current_date,10,'Profile' from generate_series(10000,10999) n
                """);
        var samples = new ArrayList<Sample>();
        long databaseMicros = databaseRoundTrip(business);
        long healthMicros;
        Sample timeout;
        try (var client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).sslContext(tls)
                .connectTimeout(Duration.ofSeconds(5)).build();
             var threads = Executors.newVirtualThreadPerTaskExecutor()) {
            var live = HttpRequest.newBuilder(URI.create(origin + "/api/v1/health/live"))
                    .timeout(Duration.ofSeconds(10)).GET().build();
            assertEquals(200, client.send(live, HttpResponse.BodyHandlers.discarding()).statusCode());
            long startProbe = System.nanoTime();
            for (int i = 0; i < 10; i++) {
                assertEquals(200, client.send(live, HttpResponse.BodyHandlers.discarding()).statusCode());
            }
            healthMicros = (System.nanoTime() - startProbe) / 10_000;
            for (int round = 0; round <= ROUNDS; round++) {
                var start = new CyclicBarrier(SESSIONS);
                var replies = new ArrayList<Future<Sample>>();
                for (int user = 0; user < SESSIONS; user++) {
                    int lane = (user + round * WRITERS) % SESSIONS;
                    int wave = round;
                    var request = request(origin, digest, cookies.get(user), lane, wave);
                    replies.add(threads.submit(() -> {
                        start.await(10, TimeUnit.SECONDS);
                        return send(client, request, wave, lane, false);
                    }));
                }
                for (var reply : replies) samples.add(reply.get(40, TimeUnit.SECONDS));
            }
            // The final statement times out after the preceding 99 updates. No partial commit is acceptable.
            business.query("""
                    alter role eu_editor set statement_timeout = '1s';
                    create sequence ops.timeout_seen;
                    grant usage on sequence ops.timeout_seen to eu_editor;
                    create function ops.delay_last() returns trigger language plpgsql as $$
                    begin perform nextval('ops.timeout_seen'); perform pg_sleep(3); return new; end $$;
                    create trigger delay_last before update on ops.orders for each row
                      when (old.id = 10099) execute function ops.delay_last()
                    """);
            timeout = send(client, request(origin, digest, cookies.getFirst(), 0, ROUNDS + 1), ROUNDS + 1, 0, true);
            // A sequence advances even when the surrounding transaction rolls back.
            assertEquals("t", business.query("select is_called from ops.timeout_seen"));
            assertEquals("FAILED", platform.query("select outcome from operation where id='" + timeout.operation + "'"));
            assertEquals("0", business.query("select count(*) from annper_evidence.receipt where operation_id='"
                    + timeout.operation + "'"));
        }
        assertEquals("1000", business.query("select count(*) from ops.orders where id between 10000 and 10999"
                + " and version=" + (ROUNDS + 2) + " and owner='Wave" + ROUNDS + "'"));
        var writes = samples.stream().filter(Sample::write).toList();
        assertEquals(writes.size(), writes.stream().map(Sample::operation).distinct().count());
        String pairs = String.join(",", writes.stream().map(s -> "('" + s.operation + "'::uuid,'"
                + s.correlation + "'::uuid)").toList());
        assertEquals("" + writes.size(), platform.query("select count(*) from operation join (values " + pairs
                + ") as sent(id,correlation_id) using(id,correlation_id) where outcome='COMMITTED' and expected_rows=100"));
        assertEquals("" + writes.size(), business.query("select count(*) from (select operation_id from "
                + "annper_evidence.receipt join annper_evidence.changed_row using(operation_id) join (values " + pairs
                + ") sent(operation_id,correlation) using(operation_id) where row_count=100 group by operation_id "
                + "having count(*)=100) batches"));
        var log = host.output();
        assertEquals(samples.size(), samples.stream().map(Sample::correlation).distinct().count());
        assertTrue(samples.stream().allMatch(s -> log.contains(s.correlation.toString())));
        assertFalse(cookies.stream().anyMatch(cookie -> log.contains(cookie.substring("q_session=".length()))));
        var changes = samples.stream().filter(s -> s.write && s.round > 0).toList();
        var reads = samples.stream().filter(s -> !s.write && s.round > 0).toList();
        var result = Map.of("sessions", SESSIONS, "rowsPerChange", SIZE, "warmupRounds", 1,
                "readP95Micros", p95(reads), "changeP95Micros", p95(changes), "databaseRoundTripMicros", databaseMicros,
                "httpsRoundTripMicros", healthMicros, "rolledBackTimeout", timeout, "samples", samples);
        Files.writeString(Path.of("target/change-profile.json"), JSON.writeValueAsString(result));
        System.out.println("Interactive change p95 (microseconds): " + p95(changes));
        assertTrue(p95(changes) <= 2_000_000, "NFR-PERF-003 change p95 exceeded two seconds");
    }

    private static long databaseRoundTrip(PlatformDatabase db) throws Exception {
        var settings = db.settings();
        try (var connection = DriverManager.getConnection(settings.get("ANNPER_STORE_URL"),
                settings.get("ANNPER_STORE_USERNAME"), settings.get("ANNPER_STORE_PASSWORD"));
             var statement = connection.createStatement()) {
            statement.execute("select 1");
            long start = System.nanoTime();
            for (int i = 0; i < 10; i++) statement.execute("select 1");
            return (System.nanoTime() - start) / 10_000;
        }
    }

    private static long p95(List<Sample> samples) {
        return samples.stream().mapToLong(Sample::micros).sorted().toArray()[(int) Math.ceil(samples.size() * .95) - 1];
    }

    private static HttpRequest request(String origin, String digest, String cookie, int lane, int round) {
        var builder = HttpRequest.newBuilder().timeout(Duration.ofSeconds(30)).header("Cookie", cookie);
        if (lane >= WRITERS) return builder.uri(URI.create(origin + ORDERS + "rows?definitionVersion=" + digest
                + "&id=O51")).GET().build();
        var body = JSON.createObjectNode().put("definitionVersion", digest).put("key", UUID.randomUUID().toString());
        var edits = body.putArray("changes");
        for (int i = 0; i < SIZE; i++) {
            edits.addObject().put("action","UPDATE").put("id","O" + (10000 + lane * SIZE + i))
                    .put("version", Integer.toString(round + 1)).putObject("fields").put("owner","Wave" + round);
        }
        return builder.uri(URI.create(origin + ORDERS + "changes")).header("Origin", origin)
                .header("Referer", origin + "/").header("Content-Type", "application/json")
                .header("X-Annper-CSRF", "change").POST(HttpRequest.BodyPublishers.ofString(body.toString())).build();
    }

    private static Sample send(HttpClient client, HttpRequest request, int round, int lane, boolean timeout) throws Exception {
        long start = System.nanoTime();
        var result = client.send(request, HttpResponse.BodyHandlers.ofByteArray());
        long micros = (System.nanoTime() - start) / 1000;
        var id = UUID.fromString(result.headers().firstValue("X-Correlation-ID").orElseThrow());
        assertEquals(200, result.statusCode(), "Request " + id);
        var reply = JSON.readTree(result.body());
        var rows = reply.path("rows");
        UUID operation = null;
        if (lane < WRITERS) {
            operation = UUID.fromString(reply.path("operation").asString());
            assertEquals(timeout ? "FAILED" : "COMMITTED", reply.path("outcome").asString(), "Operation " + operation);
            assertEquals(timeout ? 0 : SIZE, rows.size());
            for (int i = 0; i < rows.size(); i++) {
                assertEquals("O" + (10000 + lane * SIZE + i), rows.get(i).path("id").asString());
                assertEquals("" + (round + 2), rows.get(i).path("version").asString());
            }
        } else {
            assertEquals(1, rows.size());
            assertEquals("O51", rows.get(0).path("id").asString());
        }
        return new Sample(round, lane < WRITERS, micros, id, operation);
    }
}
