package dev.mars.annper.acceptance;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.condition.DisabledIfSystemProperty;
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
    private static final String VALIDATE = "/api/v1/values/validate";
    private static final JsonMapper JSON = JsonMapper.builder().build();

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
    void packagedAndPublishedContractMatchTheClientBaseline() throws Exception {
        var expected = JSON.readTree(Files.readString(Path.of("src/main/openapi/openapi.json")));
        var packaged = JSON.readTree(Files.readString(Path.of("target/contract/openapi.json")));
        assertEquals(expected, packaged, "API contract drift. Review target/contract/openapi.json against src/main/openapi/openapi.json");
        var response = get("/api/v1/openapi", "Accept", "application/json");
        assertEquals(200, response.statusCode());
        assertEquals("3.1.0", expected.path("openapi").asString());
        assertEquals("1.0.0", expected.path("info").path("version").asString());
        assertEquals(expected, JSON.readTree(response.body()), "Published contract differs from the generated client input");
    }

    @Test
    @DisabledIfSystemProperty(named = "skip.npm", matches = "true")
    void keyboardAndAccessibilityInBothShells(@TempDir Path profile) throws java.io.IOException {
        ShellChecks.run(address, profile);
    }

    @Test
    @DisabledIfSystemProperty(named = "skip.npm", matches = "true")
    void typescriptClientCanUseThePackagedHost() throws Exception {
        var ui = Path.of("../../ui").toAbsolutePath().normalize();
        var tools = ui.resolve("target/frontend/node");
        var node = Files.exists(tools.resolve("node.exe")) ? tools.resolve("node.exe") : tools.resolve("node");
        var check = new ProcessBuilder(node.toString(), "--experimental-strip-types", "tests/live-contract.mjs", address)
                .directory(ui.toFile()).redirectErrorStream(true).start();
        try {
            if (!check.waitFor(30, TimeUnit.SECONDS)) throw new AssertionError("The TypeScript client timed out");
            assertEquals(0, check.exitValue(), new String(check.getInputStream().readAllBytes()));
        } finally {
            if (check.isAlive()) check.destroyForcibly().waitFor();
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"decimal\":\"0.0000\",\"integer\":\"-9223372036854775808\",\"flag\":false,\"text\":\"\"}",
            "{\"date\":\"2024-02-29\",\"instant\":\"2026-12-23T16:00:00.123456789Z\",\"text\":null}",
            "{\"decimal\":null,\"integer\":null,\"date\":null,\"instant\":null,\"flag\":null}",
            "{\"decimal\":\"12345678901234567890.012300\",\"integer\":\"9007199254740993\"}"})
    void preservesTypedValuesIncludingOmittedProperties(String body) throws Exception {
        var response = post(body, "application/json");
        assertEquals(200, response.statusCode(), response::body);
        assertEquals(JSON.readTree(body), JSON.readTree(response.body()));
    }

    @Test
    void reportsAllInvalidFieldsWithoutEchoingPrivateInput() throws Exception {
        var response = post("""
                {"decimal":"private-value","integer":"9223372036854775808","flag":"false",
                 "instant":"2026-12-01T08:00:00+08:00","date":"2025-02-29","text":1}
                """, "application/json");
        checkProblem(response, 422, "invalid-values");
        var issues = JSON.readTree(response.body()).path("issues");
        assertEquals(List.of("/date", "/decimal", "/flag", "/instant", "/integer", "/text"),
                issues.valueStream().map(issue -> issue.path("path").asString()).sorted().toList());
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "{", "null", "[]", "{}", "{\"text\":\"private-value\"} {}",
            "{\"unknown\":\"private-value\"}", "{\"flag\":true,\"flag\":false}"})
    void rejectsMalformedOrAmbiguousBodies(String body) throws Exception {
        checkProblem(post(body, "application/json"), 400, "invalid-request");
    }

    @Test
    void enforcesBodySizeAndMediaType() throws Exception {
        checkProblem(post("x".repeat(16385), "application/json"), 413, "request-too-large");
        checkProblem(post("private-value", "text/plain"), 415, "unsupported-media-type");
        checkProblem(get(VALIDATE), 405, "method-not-allowed");
    }

    @Test
    void rejectsNumericCoercionAndInvalidDateTimes() throws Exception {
        var response = post("""
                {"integer":9007199254740993, "decimal":0.1, "instant":"2026-02-30T00:00:00Z"}
                """, "application/json");
        checkProblem(response, 422, "invalid-values");
        assertEquals(3, JSON.readTree(response.body()).path("issues").size());
    }

    private HttpResponse<String> post(String body, String media) throws Exception {
        var sent = UUID.randomUUID().toString();
        var request = HttpRequest.newBuilder(URI.create(address + VALIDATE)).timeout(Duration.ofSeconds(10))
                .header(CORRELATION_ID, sent).header("Content-Type", media)
                .POST(HttpRequest.BodyPublishers.ofString(body)).build();
        var response = client.send(request, BodyHandlers.ofString());
        assertEquals(sent, correlationId(response));
        return response;
    }

    private static void checkProblem(HttpResponse<String> response, int status, String code) {
        assertEquals(status, response.statusCode(), response::body);
        assertEquals("application/problem+json", response.headers().firstValue("Content-Type").orElse("").split(";")[0]);
        var problem = JSON.readTree(response.body());
        assertEquals(status, problem.path("status").asInt());
        assertEquals(code, problem.path("code").asString());
        assertEquals(correlationId(response), problem.path("correlationId").asString());
        assertEquals("rejected", problem.path("outcome").asString());
        assertFalse(problem.path("retryable").asBoolean(true));
        assertFalse(response.body().contains("private-value"));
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
