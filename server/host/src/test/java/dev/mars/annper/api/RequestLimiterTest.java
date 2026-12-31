package dev.mars.annper.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;

class RequestLimiterTest {
    private final AtomicLong clock = new AtomicLong();

    @Test
    void rejectsInvalidLimits() {
        assertThrows(IllegalArgumentException.class, () -> new RequestLimiter(0, 1, 1, clock::get));
        assertThrows(IllegalArgumentException.class, () -> new RequestLimiter(1, -1, 1, clock::get));
        assertThrows(IllegalArgumentException.class, () -> new RequestLimiter(1, 1, 0, clock::get));
    }

    @Test
    void completingARequestReleasesConcurrencyButDoesNotRefundItsRateToken() {
        var limits = new RequestLimiter(2, 2, 1, clock::get);
        assertTrue(limits.acquire("a"));
        assertFalse(limits.acquire("a"));
        assertTrue(limits.acquire("b"));
        limits.release("a");
        assertTrue(limits.acquire("a"));
        limits.release("a");
        assertFalse(limits.acquire("a"));
        clock.set(499_999_999);
        assertFalse(limits.acquire("a"));
        clock.incrementAndGet();
        assertTrue(limits.acquire("a"));
        limits.release("a");
        assertFalse(limits.acquire("a"));
    }

    @Test
    void concurrentCallersShareAnActiveRequestLimit() {
        var limits = new RequestLimiter(100, 100, 5, clock::get);
        var admitted = new AtomicInteger();
        try (var threads = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < 100; i++) {
                threads.submit(() -> { if (limits.acquire("peer")) admitted.incrementAndGet(); });
            }
        }
        assertEquals(5, admitted.get());
        clock.set(60_000_000_000L);
        assertFalse(limits.acquire("peer"));
        limits.release("peer");
        assertTrue(limits.acquire("peer"));
    }

    @Test
    void boundsTheTableAndReclaimsOnlyReplenishedIdlePeers() {
        var limits = new RequestLimiter(1, 2, 1, clock::get);
        for (int i = 0; i < 4096; i++) {
            String peer = "peer-" + i;
            assertTrue(limits.acquire(peer));
            limits.release(peer);
            assertTrue(limits.acquire(peer));
            limits.release(peer);
        }
        assertFalse(limits.acquire("new"));
        clock.set(1_000_000_000);
        assertFalse(limits.acquire("new"));
        assertTrue(limits.acquire("peer-0"));
        clock.set(2_000_000_000);
        assertTrue(limits.acquire("new"));
        assertFalse(limits.acquire("peer-0"));
    }
}
