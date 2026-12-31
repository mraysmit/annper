package dev.mars.annper.api;

import java.util.HashMap;
import java.util.Map;
import java.util.function.LongSupplier;

/** One token bucket and in-flight count per socket peer, shared by this host's event loops. */
final class RequestLimiter {
    private static final long SECOND = 1_000_000_000L;
    private static final int MAX_PEERS = 4096;
    private final int perSecond;
    private final int burst;
    private final int concurrency;
    private final LongSupplier clock;
    private final Map<String, Peer> peers = new HashMap<>();
    private long lastSweep;

    RequestLimiter(int perSecond, int burst, int concurrency, LongSupplier clock) {
        if (perSecond < 1 || burst < 1 || concurrency < 1) {
            throw new IllegalArgumentException("annper.requests limits must be positive");
        }
        this.perSecond = perSecond;
        this.burst = burst;
        this.concurrency = concurrency;
        this.clock = clock;
        lastSweep = clock.getAsLong();
    }

    synchronized boolean acquire(String address) {
        long now = clock.getAsLong();
        if (now - lastSweep >= SECOND) {
            // Never evict active requests or allow address churn to reset a depleted bucket.
            peers.values().removeIf(peer -> peer.active == 0 && peer.available(now) >= burst);
            lastSweep = now;
        }
        var peer = peers.get(address);
        if (peer == null) {
            if (peers.size() >= MAX_PEERS) return false;
            peer = new Peer(now);
            peers.put(address, peer);
        }
        double available = peer.available(now);
        if (peer.active >= concurrency || available < 1) return false;
        peer.tokens = available - 1;
        peer.updated = now;
        peer.active++;
        return true;
    }

    synchronized void release(String address) {
        peers.get(address).active--;
    }

    private final class Peer {
        double tokens = burst;
        long updated;
        int active;

        Peer(long now) {
            updated = now;
        }

        double available(long now) {
            return Math.min(burst, tokens + (now - updated) * (double) perSecond / SECOND);
        }
    }
}
