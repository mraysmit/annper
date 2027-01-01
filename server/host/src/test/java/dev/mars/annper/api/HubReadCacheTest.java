package dev.mars.annper.api;

import static org.junit.jupiter.api.Assertions.*;

import dev.mars.annper.access.ApplicationPolicy.Membership;
import dev.mars.annper.access.BusinessPolicy.ReadScope;
import dev.mars.annper.api.HubReadCache.Authority;
import dev.mars.annper.api.HubReadCache.Result;
import dev.mars.annper.api.HubResource.Page;
import dev.mars.annper.definition.HubSchema;
import dev.mars.annper.definition.OperationsHub;
import dev.mars.annper.query.HubQueries.Filter;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.SubjectId;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.OptionalLong;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;

class HubReadCacheTest {
    private static final Filter FIRST = new Filter(0, null, null, null, null, null, null, false);
    private static final ReadScope ORDERS = new ReadScope("orders", "EU", Set.of("id"));
    private static final Membership EDITOR = new Membership(false, Map.of("orders", Set.of("Refresh")), Set.of("editor"));
    private static final Authority EAST = identity("session", "east", "EU", "definition", 1, EDITOR);
    private static final Page PAGE = new Page(List.of(Map.of("id", "O51")), null);
    private final AtomicLong clock = new AtomicLong();
    private final HubReadCache cache = new HubReadCache(clock::get, 32, 1024);

    private static Authority identity(String session, String subject, String region, String definition,
                                      long revision, Membership member) {
        var actor = new PublishedAccess.Access(new SubjectId(subject), region, member, Digest.of(definition),
                revision, 1, definition);
        return Authority.of(Digest.of(session), actor, OperationsHub.catalogue(false, false));
    }

    private Result read(Authority authority, ReadScope scope, Filter filter) {
        return cache.page(authority, scope, filter, false, () -> OptionalLong.of(0), () -> PAGE);
    }

    @Test
    void separatesSessionSubjectMembershipRegionDefinitionPolicyRevisionAndProjection() {
        var original = read(EAST, ORDERS, FIRST);
        var reader = new Membership(false, EDITOR.options(), Set.of("reader"));
        for (var different : List.of(
                identity("session2", "east", "EU", "definition", 1, EDITOR),
                identity("session", "other", "EU", "definition", 1, EDITOR),
                identity("session", "east", "UK", "definition", 1, EDITOR),
                identity("session", "east", "EU", "changed", 1, EDITOR),
                identity("session", "east", "EU", "definition", 2, EDITOR),
                identity("session", "east", "EU", "definition", 1, reader))) {
            assertNotEquals(original.tag(), read(different, ORDERS, FIRST).tag());
        }
        assertFalse(read(EAST, new ReadScope("orders", "EU", Set.of("id", "status")), FIRST).hit());
        assertFalse(read(EAST, new ReadScope("orders", "UK", Set.of("id")), FIRST).hit());
        assertTrue(read(EAST, ORDERS, FIRST).hit());
    }

    @Test
    void separatesAllQueryInputsAndLookupMode() {
        read(EAST, ORDERS, FIRST);
        for (var filter : List.of(
                new Filter(1, null, null, null, null, null, null, false),
                new Filter(0, 51L, null, null, null, null, null, false),
                new Filter(0, null, "Draft", null, null, null, null, false),
                new Filter(0, null, null, "mill", null, null, null, false),
                new Filter(0, null, null, null, "UK", null, null, false),
                new Filter(0, null, null, null, null, 41L, null, false),
                new Filter(0, null, null, null, null, null, LocalDate.EPOCH, false),
                new Filter(0, null, null, null, null, null, null, true),
                new Filter(0, null, null, null, null, null, null, false, 1L),
                new Filter(0, null, null, null, null, null, null, false, null, true))) {
            assertFalse(read(EAST, ORDERS, filter).hit());
            assertTrue(read(EAST, ORDERS, filter).hit());
        }
    }

    @Test
    void forcedRefreshReplacesTheTagAndFailureDoesNotResurrectOldData() {
        var tag = read(EAST, ORDERS, FIRST).tag();
        var hit = read(EAST, ORDERS, FIRST);
        assertEquals(tag, hit.tag());
        assertEquals(304, hit.response("\"old\", W/" + tag).getStatus());
        assertEquals(200, hit.response("\"other\"").getStatus());
        var fresh = cache.page(EAST, ORDERS, FIRST, true, () -> OptionalLong.of(0), () -> new Page(List.of(), null));
        assertNotEquals(tag, fresh.tag());
        assertEquals(200, fresh.response(tag).getStatus());
        assertSame(fresh.body(), read(EAST, ORDERS, FIRST).body());
        assertThrows(SecurityException.class, () -> cache.page(EAST, ORDERS, FIRST, true,
                () -> OptionalLong.of(0), () -> { throw new SecurityException(); }));
        assertFalse(read(EAST, ORDERS, FIRST).hit());
    }

    @Test
    void honorsCatalogueExpiryWithoutExtendingLifetimeOnAccess() {
        var seconds = Map.of("orders", 30, "customers", 60, "employees", 300, "products", 300,
                "regions", 300, "sales", 900);
        seconds.forEach((dataset, lifetime) -> {
            var scope = new ReadScope(dataset, "EU", Set.of("id"));
            var first = read(EAST, scope, FIRST);
            clock.addAndGet(TimeUnit.SECONDS.toNanos(lifetime) - 1);
            assertEquals(first.tag(), read(EAST, scope, FIRST).tag());
            clock.incrementAndGet();
            assertFalse(read(EAST, scope, FIRST).hit());
        });
        for (var dataset : List.of("inventory", "associations")) {
            var scope = new ReadScope(dataset, "EU", Set.of("id"));
            assertNull(read(EAST, scope, FIRST).tag());
            assertFalse(read(EAST, scope, FIRST).hit());
        }
        assertThrows(IllegalArgumentException.class, () -> HubSchema.cachePolicy("unregistered"));
    }

    @Test
    void bypassesUnresolvedWritesAndNeverCachesAReadAcrossACommit() {
        var original = read(EAST, ORDERS, FIRST);
        var uncertain = cache.page(EAST, ORDERS, FIRST, false, OptionalLong::empty, () -> PAGE);
        assertNull(uncertain.tag());
        assertEquals(200, uncertain.response(original.tag()).getStatus());
        var generation = new AtomicLong(1);
        var racing = cache.page(EAST, ORDERS, FIRST, false, () -> OptionalLong.of(generation.get()), () -> {
            generation.incrementAndGet();
            return PAGE;
        });
        assertNull(racing.tag());
        var settled = cache.page(EAST, ORDERS, FIRST, false, () -> OptionalLong.of(2), () -> PAGE);
        assertNotEquals(original.tag(), settled.tag());
        assertFalse(settled.hit());
    }

    @Test
    void enforcesLeastRecentlyUsedCapacityAndSerializedSizeLimits() {
        var small = new HubReadCache(clock::get, 1, 128);
        var first = small.page(EAST, ORDERS, FIRST, false, () -> OptionalLong.of(0), () -> PAGE);
        assertNotNull(first.tag());
        var layout = new HubSchema.Layout(List.of(), Map.of(), Map.of());
        small.layout(EAST, false, () -> layout);
        assertFalse(small.page(EAST, ORDERS, FIRST, false, () -> OptionalLong.of(0), () -> PAGE).hit());
        var oversized = new Page(List.of(Map.of("id", "a".repeat(256))), null);
        assertNull(small.page(EAST, ORDERS, FIRST, true, () -> OptionalLong.of(0), () -> oversized).tag());
        assertFalse(small.page(EAST, ORDERS, FIRST, false, () -> OptionalLong.of(0), () -> PAGE).hit());
    }

    @Test
    void logoutDiscardsLayoutsRowsAndPendingFillsForOnlyThatSession() {
        var other = identity("other", "east", "EU", "definition", 1, EDITOR);
        var layout = new HubSchema.Layout(List.of(), Map.of(), Map.of());
        var tag = cache.layout(EAST, false, () -> layout).tag();
        assertNotEquals(tag, cache.layout(EAST, true, () -> layout).tag());
        cache.layout(other, false, () -> layout);
        read(EAST, ORDERS, FIRST);
        var pending = cache.page(EAST, ORDERS, FIRST, true, () -> OptionalLong.of(0), () -> {
            cache.discard(EAST.session());
            return PAGE;
        });
        assertNull(pending.tag());
        assertFalse(read(EAST, ORDERS, FIRST).hit());
        assertFalse(cache.layout(EAST, false, () -> layout).hit());
        assertTrue(cache.layout(other, false, () -> layout).hit());
    }
}
