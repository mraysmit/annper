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
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

/** Opt-in HTTPS page timings for a full 10,000-row selection, measured outside the mixed workload. */
class InteractiveReadProfile {
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private record Sample(UUID reference, long micros, int bytes) {}
    private record Response(Sample sample, String tag, byte[] body) {}
    private record Summary(long p95Micros, long p99Micros, long totalMicros, List<Sample> samples) {}

    @Test
    @Timeout(480)
    void measurePages(@TempDir Path root) throws Exception {
        new HubJourneyIT().exercise(root, HubJourneyIT.Profile.READS);
    }

    static void measure(String origin, Path key, String password, PlatformDatabase platform,
                        PlatformDatabase business, Page editor) throws Exception {
        var trust = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        trust.init(KeyStore.getInstance(key.toFile(), password.toCharArray()));
        var tls = SSLContext.getInstance("TLS");
        tls.init(null, trust.getTrustManagers(), null);
        editor.getByText("Harbour Mill").first().waitFor();
        var session = editor.context().cookies(origin).stream().filter(c -> c.name.equals("q_session"))
                .findFirst().orElseThrow();
        assertTrue(session.secure && session.httpOnly);
        editor.close();
        String digest = platform.query("select digest from definition_version where application='ops' and version=1");
        // Keep the foreign row in the middle of the scan. Every page must still be complete and ordered.
        business.query("""
                insert into ops.orders(id,partition_id,version,updated_by,updated_at,customer,product,order_date,amount,owner)
                overriding system value
                select n,'EU',1,'seed',now(),41,1,current_date,10,'ReadProfile' from generate_series(20000,29999) n
                    where n <> 25000;
                insert into ops.orders(id,partition_id,version,updated_by,updated_at,customer,product,order_date,amount,owner)
                overriding system value values (25000,'UK',1,'seed',now(),42,1,current_date,10,'ReadProfile'),
                    (30000,'EU',1,'seed',now(),41,1,current_date,10,'ReadProfile')
                """);
        String url = origin + "/api/v1/hub/orders/rows?definitionVersion=" + digest + "&search=ReadProfile";
        var cold = new ArrayList<Sample>();
        var warm = new ArrayList<Sample>();
        var validated = new ArrayList<Sample>();
        long httpsMicros;
        int columns = 0;
        try (var client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).sslContext(tls)
                .connectTimeout(Duration.ofSeconds(5)).build()) {
            var live = HttpRequest.newBuilder(URI.create(origin + "/api/v1/health/live")).timeout(Duration.ofSeconds(10)).build();
            var discard = HttpResponse.BodyHandlers.discarding();
            assertEquals(200,client.send(live,discard).statusCode());
            long start = System.nanoTime();
            for (int i = 0; i < 10; i++) assertEquals(200,client.send(live,discard).statusCode());
            httpsMicros = (System.nanoTime()-start)/10_000;
            String cursor = "";
            int expected = 20000;
            for (int page = 0; page < 200; page++) {
                var request = HttpRequest.newBuilder(URI.create(url + cursor)).timeout(Duration.ofSeconds(20))
                        .header("Cookie","q_session="+session.value);
                var first = read(client,request.build());
                var repeat = read(client,request.build());
                var unchanged = read(client,request.header("If-None-Match",first.tag()).build());
                assertEquals(first.tag(),repeat.tag());
                assertEquals(first.tag(),unchanged.tag());
                assertTrue(Arrays.equals(first.body(),repeat.body()));
                assertEquals(0,unchanged.body().length);
                cold.add(first.sample());
                warm.add(repeat.sample());
                validated.add(unchanged.sample());
                var body = JSON.readTree(first.body());
                var rows = body.path("rows");
                assertEquals(50,rows.size());
                for (var row : rows) {
                    if (expected == 25000) expected++;
                    assertEquals("O"+expected++,row.path("id").asString());
                    assertEquals("EU",row.path("region").asString());
                    if (columns == 0) columns = row.size();
                    assertEquals(columns,row.size());
                }
                if (page == 199) assertTrue(body.path("next").isNull());
                else {
                    assertEquals(rows.get(49).path("id"),body.path("next"));
                    cursor = "&after=" + body.path("next").asString();
                }
            }
            assertEquals(30001,expected);
        }
        var groups = Map.of("cold",summarize(cold),"warm",summarize(warm),"conditional",summarize(validated));
        assertEquals(600,groups.values().stream().flatMap(s -> s.samples().stream()).map(Sample::reference).distinct().count());
        var report = Map.of("groups",groups,"rows",10_000,"columns",columns,"pageSize",50,"httpsRoundTripMicros",httpsMicros,
                "databaseRoundTripMicros",InteractiveChangeProfile.databaseRoundTrip(business));
        Files.writeString(Path.of("target/read-profile.json"),JSON.writeValueAsString(report));
        groups.forEach((mode,group) -> {
            assertTrue(group.p95Micros() <= 2_000_000,mode+" page p95 exceeded two seconds");
            assertTrue(group.p99Micros() <= 5_000_000,mode+" page p99 exceeded five seconds");
        });
    }

    private static Response read(HttpClient client, HttpRequest request) throws Exception {
        long start = System.nanoTime();
        var response = client.send(request,HttpResponse.BodyHandlers.ofByteArray());
        long micros = (System.nanoTime()-start)/1000;
        UUID reference = UUID.fromString(response.headers().firstValue("X-Correlation-ID").orElseThrow());
        assertEquals(request.headers().firstValue("If-None-Match").isPresent() ? 304 : 200,response.statusCode(),reference.toString());
        return new Response(new Sample(reference,micros,response.body().length),
                response.headers().firstValue("ETag").orElseThrow(),response.body());
    }

    private static Summary summarize(List<Sample> samples) {
        var sorted = samples.stream().mapToLong(Sample::micros).sorted().toArray();
        assertEquals(200,sorted.length);
        return new Summary(sorted[189], sorted[197], Arrays.stream(sorted).sum(), samples);
    }
}
