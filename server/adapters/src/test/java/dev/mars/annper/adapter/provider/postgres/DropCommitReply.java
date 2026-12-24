package dev.mars.annper.adapter.provider.postgres;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/** Relays one local PostgreSQL test connection until the server confirms COMMIT, then closes both sockets. */
final class DropCommitReply implements AutoCloseable {
    private final ServerSocket listener;
    private final CompletableFuture<Void> dropped = new CompletableFuture<>();

    DropCommitReply(String host, int port) throws IOException {
        listener = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
        Thread.startVirtualThread(() -> {
            try (var client = listener.accept(); var server = new Socket(host, port)) {
                server.setSoTimeout(15000);
                Thread.startVirtualThread(() -> {
                    try {
                        client.getInputStream().transferTo(server.getOutputStream());
                    } catch (IOException closed) {
                        dropped.completeExceptionally(closed);
                    }
                });
                var from = new DataInputStream(server.getInputStream());
                var to = new DataOutputStream(client.getOutputStream());
                // Backend frames are one tag, a length including its four bytes, then the payload.
                while (true) {
                    int tag = from.readUnsignedByte();
                    int length = from.readInt();
                    var payload = new byte[length - 4];
                    from.readFully(payload);
                    if (tag == 'C' && Arrays.equals(payload, "COMMIT\0".getBytes(StandardCharsets.US_ASCII))) {
                        dropped.complete(null);
                        return;
                    }
                    to.writeByte(tag);
                    to.writeInt(length);
                    to.write(payload);
                }
            } catch (Exception failure) {
                dropped.completeExceptionally(failure);
            }
        });
    }

    int port() {
        return listener.getLocalPort();
    }

    void verifyDropped() throws Exception {
        dropped.get(5, TimeUnit.SECONDS);
    }

    @Override
    public void close() throws IOException {
        listener.close();
    }
}
