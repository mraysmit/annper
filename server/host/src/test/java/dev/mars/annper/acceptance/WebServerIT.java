package dev.mars.annper.acceptance;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.file.Path;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.api.parallel.Execution;
import org.junit.jupiter.api.parallel.ExecutionMode;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

/** Sends real requests to one packaged web server. The tests share its log, so they run one after another. */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@Execution(ExecutionMode.SAME_THREAD)
class WebServerIT {

    private static final String CORRELATION_ID = "X-Correlation-ID";

    private final HttpClient client = HttpClient.newHttpClient();
    private Program server;
    private String address;

    @BeforeAll
    void start(@TempDir Path directory) throws Exception {
        server = new Program("host", directory, PlatformDatabase.shared().settings());
        address = server.awaitAddress();
    }

    @AfterAll
    void stop() throws Exception {
        if (server != null) server.close();
        client.close();
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/v1/health/live", "/api/v1/health/ready"})
    void reportsItsHealth(String path) throws Exception {
        var response = get(path);
        assertEquals(200, response.statusCode());
        assertEquals("UP", new JsonMapper().readTree(response.body()).path("status").asString());
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/v1/health/live", "/api/v1/missing", "/workspace/", "/studio/", "/missing"})
    void givesEveryResponseItsOwnCorrelationId(String path) throws Exception {
        var first = correlationId(get(path));
        var second = correlationId(get(path));
        assertNotEquals(first, second);
        assertEquals(4, UUID.fromString(first).version());
    }

    @Test
    void keepsTheCorrelationIdOfTheCallerAndLogsIt() throws Exception {
        var sent = UUID.randomUUID().toString();
        assertEquals(sent, correlationId(get("/api/v1/kept", CORRELATION_ID, sent)));
        assertEquals(sent, server.awaitLog("GET /api/v1/kept answered 404").path("correlationId").asString());
    }

    @Test
    void replacesACorrelationIdThatIsNotAUuid() throws Exception {
        var used = correlationId(get("/api/v1/replaced", CORRELATION_ID, "not a UUID"));
        assertNotEquals("not a UUID", used);
        assertEquals(used, server.awaitLog("/api/v1/replaced").path("correlationId").asString());
    }

    @Test
    void keepsTheQueryOutOfTheLog() throws Exception {
        get("/api/v1/search?name=private-value");
        server.awaitLog("GET /api/v1/search answered 404");
        assertFalse(server.output().contains("private-value"), server.output());
    }

    private HttpResponse<String> get(String path, String... headers) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(address + path)).timeout(Duration.ofSeconds(10));
        if (headers.length > 0) request.headers(headers);
        return client.send(request.build(), BodyHandlers.ofString());
    }

    private static String correlationId(HttpResponse<?> response) {
        return response.headers().firstValue(CORRELATION_ID).orElseThrow();
    }
}
