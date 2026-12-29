package dev.mars.annper.acceptance;

import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.nio.file.Path;
import java.util.List;
import org.jacoco.core.runtime.RemoteControlReader;
import org.jacoco.core.runtime.RemoteControlWriter;
import org.jacoco.core.tools.ExecFileLoader;

/** Collect before the test forcibly stops the child JVM, including on Windows. */
final class HostCoverage implements AutoCloseable {
    private final ServerSocket listener;

    static HostCoverage attach(String module, List<String> command) throws IOException {
        String agent = System.getProperty("annper.coverage.agent");
        if (agent == null || !module.equals("host")) return null;
        var coverage = new HostCoverage();
        command.add("-javaagent:" + agent + "=output=tcpclient,address=127.0.0.1,port="
                + coverage.listener.getLocalPort() + ",dumponexit=false,includes=dev.mars.annper.*");
        return coverage;
    }

    private HostCoverage() throws IOException {
        listener = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
        listener.setSoTimeout(5000);
    }

    void collect() throws IOException {
        try (var connection = listener.accept()) {
            connection.setSoTimeout(5000);
            var data = new ExecFileLoader();
            var writer = new RemoteControlWriter(connection.getOutputStream());
            var reader = new RemoteControlReader(connection.getInputStream());
            reader.setSessionInfoVisitor(data.getSessionInfoStore());
            reader.setExecutionDataVisitor(data.getExecutionDataStore());
            writer.visitDumpCommand(true, false);
            if (!reader.read()) throw new IOException("No coverage dump from host");
            data.save(Path.of("target", "jacoco.exec").toFile(), true);
        }
    }

    @Override public void close() throws IOException { listener.close(); }
}
