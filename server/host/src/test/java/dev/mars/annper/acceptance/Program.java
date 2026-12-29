package dev.mars.annper.acceptance;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** A packaged program in its own process, started as a deployment starts it. Only the test supplies its settings. */
final class Program implements AutoCloseable {

    private static final JsonMapper JSON = new JsonMapper();
    private static final long LIMIT_SECONDS = 30;

    private final Process process;
    private final HostCoverage coverage;
    private final BlockingQueue<String> lines = new LinkedBlockingQueue<>();
    private final StringBuffer output = new StringBuffer();
    private final Thread reader;

    /**
     * @param module {@code host} or {@code worker}
     * @param directory the program's working directory, which may hold {@code config/application.properties}
     * @param options Java options, such as {@code -Dannper.store.engine=postgresql}
     */
    Program(String module, Path directory, Map<String, String> environment, String... options) throws IOException {
        var command = new ArrayList<>(List.of(Path.of(System.getProperty("java.home"), "bin", "java").toString()));
        coverage = HostCoverage.attach(module, command);
        command.addAll(List.of(options));
        command.addAll(List.of("-Dquarkus.http.port=0", "-jar", packaged(module).resolve("quarkus-run.jar").toString()));

        var builder = new ProcessBuilder(command).directory(directory.toFile()).redirectErrorStream(true);
        // A setting on the developer's computer must not decide the result.
        builder.environment().keySet().removeIf(name -> name.startsWith("ANNPER_") || name.startsWith("QUARKUS_"));
        builder.environment().putAll(environment);
        try {
            process = builder.start();
        } catch (IOException failure) {
            if (coverage != null) coverage.close();
            throw failure;
        }
        reader = Thread.ofVirtual().start(this::read);
    }

    /** The folder that holds a packaged program and its libraries. */
    static Path packaged(String module) {
        // A deployment rehearsal tests the distribution built by the pinned image.
        var release = System.getProperty("annper.test.release");
        if (release != null) return Path.of(release, module).toAbsolutePath().normalize();
        return Path.of("..", module, "target", "quarkus-app").toAbsolutePath().normalize();
    }

    static void writeDefaults(Path directory, String settings) throws IOException {
        Files.writeString(Files.createDirectories(directory.resolve("config")).resolve("application.properties"), settings);
    }

    /** Waits for the next log line whose message contains the text. Every line before it must also be JSON. */
    JsonNode awaitLog(String text) throws InterruptedException {
        return awaitLog(text, log -> log.path("message").asString().contains(text));
    }

    JsonNode awaitRequestLog(String id) throws InterruptedException {
        return awaitLog(id, log -> id.equals(log.path("correlationId").asString())
                && log.path("message").asString().contains(" answered "));
    }

    private JsonNode awaitLog(String text, Predicate<JsonNode> matches) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(LIMIT_SECONDS);
        while (true) {
            var line = lines.poll(deadline - System.nanoTime(), TimeUnit.NANOSECONDS);
            if (line == null) throw new AssertionError("No log line with \"" + text + "\" in:\n" + output);
            var log = JSON.readTree(line);
            if (matches.test(log)) return log;
        }
    }

    /** Waits until the web server listens and returns its address. */
    String awaitAddress() throws InterruptedException {
        var message = awaitLog("Listening on").path("message").asString();
        return message.substring(message.indexOf("http://"));
    }

    /** Waits for the program to end by itself. */
    int awaitExit() throws InterruptedException {
        if (!process.waitFor(LIMIT_SECONDS, TimeUnit.SECONDS)) throw new AssertionError("Still running:\n" + output);
        reader.join();
        return process.exitValue();
    }

    boolean endsWithin(long seconds) throws InterruptedException {
        return process.waitFor(seconds, TimeUnit.SECONDS);
    }

    String output() {
        return output.toString();
    }

    long pid() {
        return process.pid();
    }

    @Override
    public void close() throws InterruptedException, IOException {
        try (coverage) {
            if (coverage != null && process.isAlive()) coverage.collect();
        } finally {
            process.destroyForcibly().waitFor();
        }
    }

    private void read() {
        try (var text = process.inputReader()) {
            for (var line = text.readLine(); line != null; line = text.readLine()) {
                output.append(line).append('\n');
                lines.add(line);
            }
        } catch (IOException closed) {
            throw new UncheckedIOException(closed);
        }
    }
}
