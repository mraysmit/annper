package dev.mars.annper.acceptance;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class WorkerIT {

    @Test
    void runsWithoutTheWebServer(@TempDir Path directory) throws Exception {
        try (var worker = new Program("worker", directory, PlatformDatabase.shared().settings())) {
            worker.awaitLog("annper-worker 0.1.0-SNAPSHOT on JVM");
            assertFalse(worker.endsWithin(1), worker::output);
        }
    }

    @Test
    void containsNoHttpServer() throws IOException {
        try (var files = Files.walk(Program.packaged("worker"))) {
            assertEquals(List.of(), files.map(file -> file.getFileName().toString())
                    .filter(name -> name.contains("vertx-http") || name.contains("annper-host") || name.contains("annper-ui"))
                    .toList());
        }
    }

    @Test
    void theHostDoesNotShipTheWorker() throws IOException {
        try (var files = Files.walk(Program.packaged("host"))) {
            assertEquals(List.of(), files.filter(file -> file.getFileName().toString().contains("annper-worker")).toList());
        }
    }
}
