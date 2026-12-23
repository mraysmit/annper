package dev.mars.annper.acceptance;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

/** Runs both programs with a platform database of their own, which the test stops and starts again. */
class PlatformDatabaseIT {

    private static final String READY = "/api/v1/health/ready";
    private static final String WELL = "/api/v1/health/well";

    @Test
    @Timeout(120)
    void healthFollowsTheWorkerAndTheDatabase(@TempDir Path directory) throws Exception {
        try (var database = new PlatformDatabase(); var client = HttpClient.newHttpClient();
                var server = new Program("host", directory, database.settings())) {
            var address = server.awaitAddress();
            assertEquals(200, status(client, address + READY));
            assertEquals(503, status(client, address + WELL), "no worker has started");

            try (var worker = new Program("worker", directory, database.settings())) {
                awaitStatus(client, address + WELL, 200);

                database.kill();
                awaitStatus(client, address + READY, 503);
                assertEquals(503, status(client, address + WELL));
                assertEquals(200, status(client, address + "/api/v1/health/live"), "the server itself still works");
                assertEquals(Map.of("Platform database", "DOWN", "Worker", "DOWN"), checks(client, address + "/api/v1/health"),
                        "an outage reveals nothing else");
                server.awaitLog("Platform database check failed: The platform database is unavailable");
                worker.awaitLog("Could not record a sign of life: The platform database is unavailable");

                database.restart();
                awaitStatus(client, address + READY, 200);
                awaitStatus(client, address + WELL, 200);
                // That sign can be from before the outage. A new one shows that the worker did not give up.
                var lastSeen = database.query("select max(last_seen_at) from worker");
                while (database.query("select max(last_seen_at) from worker").equals(lastSeen)) Thread.sleep(500);
                assertFalse(server.output().contains(PlatformDatabase.PASSWORD));
                assertFalse(worker.output().contains(PlatformDatabase.PASSWORD));
            }
        }
    }

    /** The timeout of the test limits the wait. */
    private static void awaitStatus(HttpClient client, String address, int expected) throws Exception {
        while (status(client, address) != expected) Thread.sleep(100);
    }

    private static int status(HttpClient client, String address) throws Exception {
        return client.send(request(address), BodyHandlers.discarding()).statusCode();
    }

    /** Reads every check with its status, and fails if a check says anything more. */
    private static Map<String, String> checks(HttpClient client, String address) throws Exception {
        var checks = new HashMap<String, String>();
        for (var check : new JsonMapper().readTree(client.send(request(address), BodyHandlers.ofString()).body()).path("checks")) {
            assertEquals(Set.of("name", "status"), Set.copyOf(check.propertyNames()), check::toString);
            checks.put(check.path("name").asString(), check.path("status").asString());
        }
        return checks;
    }

    private static HttpRequest request(String address) {
        return HttpRequest.newBuilder(URI.create(address)).timeout(Duration.ofSeconds(20)).build();
    }
}
