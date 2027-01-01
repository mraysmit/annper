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
import java.sql.PreparedStatement;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Opt in with -Dit.test=InteractiveChangeProfile. Run alone, outside the parallel integration suite. */
class InteractiveChangeProfile {
    private static final int SESSIONS = 50, WRITERS = 10, SIZE = 100, ROUNDS = 10;
    private static final int PAIRS = 20;
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String ORDERS = "/api/v1/hub/orders/";
    private record Sample(int round, boolean write, long micros, UUID correlation, UUID operation) {}
    private record Reply(Sample sample, JsonNode rows) {}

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
        var inserts = new ArrayList<Sample>();
        var deletes = new ArrayList<Sample>();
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
            // Keep this single-editor workload separate from the 80/20 concurrent measurements.
            var settings = business.settings();
            try (var connection = DriverManager.getConnection(settings.get("ANNPER_STORE_URL"),
                    settings.get("ANNPER_STORE_USERNAME"), settings.get("ANNPER_STORE_PASSWORD"));
                 var evidence = connection.prepareStatement("""
                         select c.ordinal,c.row_id from annper_evidence.changed_row c
                         join annper_evidence.receipt r using(operation_id)
                         join ops.orders o on o.id=c.row_id and o.version=c.row_version
                         where c.operation_id=? and r.application='ops' and r.scope='orders'
                           and r.row_count=? and o.partition_id='EU' and o.updated_by=r.subject
                           and o.owner=? and (o.deleted_at is not null)=?
                         order by c.ordinal
                         """)) {
                for (int round = 0; round <= PAIRS; round++) {
                    var created = batch(client, origin, digest, cookies.getFirst(), round, null, evidence);
                    inserts.add(created.sample());
                    var removed = batch(client, origin, digest, cookies.getFirst(), round, created.rows(), evidence);
                    deletes.add(removed.sample());
                }
            }
            assertEquals("" + (SIZE * (PAIRS + 1)), business.query("select count(*) from ops.orders "
                    + "where owner like 'ProfilePair-%' and version=2 and deleted_at is not null"));
            assertEquals("1003", business.query("select count(*) from ops.orders where deleted_at is null"));
            assertEquals("53|2|Stores", business.query("select id,version,owner from ops.orders where partition_id='UK'"));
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
        var all = new ArrayList<>(samples);
        all.addAll(inserts);
        all.addAll(deletes);
        var writes = all.stream().filter(Sample::write).toList();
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
        assertEquals(all.size(), all.stream().map(Sample::correlation).distinct().count());
        assertTrue(all.stream().allMatch(s -> log.contains(s.correlation.toString())));
        assertFalse(cookies.stream().anyMatch(cookie -> log.contains(cookie.substring("q_session=".length()))));
        var changes = samples.stream().filter(s -> s.write && s.round > 0).toList();
        var reads = samples.stream().filter(s -> !s.write && s.round > 0).toList();
        var result = new HashMap<String, Object>();
        result.put("sessions", SESSIONS);
        result.put("rowsPerChange", SIZE);
        result.put("warmupRounds", 1);
        result.put("readP95Micros", percentile(reads, 95));
        result.put("readP99Micros", percentile(reads, 99));
        result.put("changeP95Micros", percentile(changes, 95));
        result.put("changeMaxMicros", percentile(changes, 100));
        result.put("databaseRoundTripMicros", databaseMicros);
        result.put("httpsRoundTripMicros", healthMicros);
        result.put("rolledBackTimeout", timeout);
        result.put("samples", samples);
        result.put("sequentialEditorCount", 1);
        for (var workload : Map.of("insert", inserts, "delete", deletes).entrySet()) {
            var measured = workload.getValue().stream().filter(s -> s.round > 0).toList();
            result.put(workload.getKey() + "Samples", workload.getValue());
            result.put(workload.getKey() + "P95Micros", percentile(measured, 95));
            result.put(workload.getKey() + "MaxMicros", percentile(measured, 100));
        }
        Files.writeString(Path.of("target/change-profile.json"), JSON.writeValueAsString(result));
        for (String name : List.of("change", "insert", "delete", "read")) {
            long p95 = (long) result.get(name + "P95Micros");
            System.out.println("Interactive " + name + " p95 in microseconds " + p95);
            assertTrue(p95 <= 2_000_000, name + " p95 exceeded two seconds");
        }
        assertTrue(percentile(reads, 99) <= 5_000_000, "Read p99 exceeded five seconds");
    }

    static long databaseRoundTrip(PlatformDatabase db) throws Exception {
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

    private static long percentile(List<Sample> samples, int rank) {
        return samples.stream().mapToLong(Sample::micros).sorted().toArray()[(samples.size() * rank - 1) / 100];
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
        return change(builder, origin, body);
    }

    private static HttpRequest change(HttpRequest.Builder builder, String origin, JsonNode body) {
        return builder.uri(URI.create(origin + ORDERS + "changes")).header("Origin", origin)
                .header("Referer", origin + "/").header("Content-Type", "application/json")
                .header("X-Annper-CSRF", "change").POST(HttpRequest.BodyPublishers.ofString(body.toString())).build();
    }

    private static Sample send(HttpClient client, HttpRequest request, int round, int lane, boolean timeout) throws Exception {
        var reply = exchange(client, request, round, lane < WRITERS, timeout);
        var rows = reply.rows();
        if (lane < WRITERS) {
            for (int i = 0; i < rows.size(); i++) {
                assertEquals("O" + (10000 + lane * SIZE + i), rows.get(i).path("id").asString());
                assertEquals("" + (round + 2), rows.get(i).path("version").asString());
            }
        } else {
            assertEquals(1, rows.size());
            assertEquals("O51", rows.get(0).path("id").asString());
        }
        return reply.sample();
    }

    private static Reply batch(HttpClient client, String origin, String digest, String cookie, int round,
                               JsonNode created, PreparedStatement evidence) throws Exception {
        boolean delete = created != null;
        var owner = "ProfilePair-" + round;
        var body = JSON.createObjectNode().put("definitionVersion", digest).put("key", UUID.randomUUID().toString());
        var edits = body.putArray("changes");
        for (int i = 0; i < SIZE; i++) {
            if (delete) {
                edits.addObject().put("action", "DELETE").put("id", created.get(i).path("id").asString())
                        .put("version", created.get(i).path("version").asString()).putObject("fields");
            } else {
                edits.addObject().put("action", "INSERT").putObject("fields").put("customer", "C41")
                        .put("product", "P1").put("orderDate", "2026-11-04").put("amount", "10.00")
                        .put("status", "Draft").put("owner", owner);
            }
        }
        var builder = HttpRequest.newBuilder().timeout(Duration.ofSeconds(30)).header("Cookie", cookie);
        var reply = exchange(client, change(builder, origin, body), round, true, false);
        // Check every generated key before deleting it. Database checks are outside the measured HTTP interval.
        evidence.setObject(1, reply.sample().operation());
        evidence.setInt(2, SIZE);
        evidence.setString(3, owner);
        evidence.setBoolean(4, delete);
        try (var rows = evidence.executeQuery()) {
            for (int i = 0; i < SIZE; i++) {
                assertTrue(rows.next());
                assertEquals(i, rows.getInt(1));
                var id = reply.rows().get(i).path("id").asString();
                assertEquals("O" + rows.getLong(2), id);
                if (delete) assertEquals(created.get(i).path("id").asString(), id);
                assertEquals(delete ? "2" : "1", reply.rows().get(i).path("version").asString());
            }
            assertFalse(rows.next());
        }
        return reply;
    }

    private static Reply exchange(HttpClient client, HttpRequest request, int round, boolean write, boolean timeout) throws Exception {
        long start = System.nanoTime();
        var result = client.send(request, HttpResponse.BodyHandlers.ofByteArray());
        long micros = (System.nanoTime() - start) / 1000;
        var id = UUID.fromString(result.headers().firstValue("X-Correlation-ID").orElseThrow());
        assertEquals(200, result.statusCode(), "Request " + id);
        var reply = JSON.readTree(result.body());
        var rows = reply.path("rows");
        UUID operation = null;
        if (write) {
            operation = UUID.fromString(reply.path("operation").asString());
            assertEquals(timeout ? "FAILED" : "COMMITTED", reply.path("outcome").asString(), "Operation " + operation);
            assertEquals(timeout ? 0 : SIZE, rows.size());
        }
        return new Reply(new Sample(round, write, micros, id, operation), rows);
    }
}
