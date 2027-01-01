package dev.mars.annper.api;

import dev.mars.annper.access.ApplicationPolicy.Membership;
import dev.mars.annper.access.BusinessPolicy.ReadScope;
import dev.mars.annper.definition.ApplicationCatalogue;
import dev.mars.annper.definition.HubSchema;
import dev.mars.annper.query.HubQueries.Filter;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.SubjectId;
import jakarta.inject.Singleton;
import jakarta.ws.rs.core.Response;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.OptionalLong;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

/** Host-local, disposable copies of already authorized projections. Never a source of permissions. */
@Singleton
public class HubReadCache {
    record Authority(Digest session, SubjectId subject, ApplicationId application, String catalogue, String locale,
                     Digest definition, int version, long revision, String region, Membership member) {
        static Authority of(Digest session, PublishedAccess.Access actor, ApplicationCatalogue catalogue) {
            return new Authority(session, actor.subject(), catalogue.provider().application(), catalogue.compilerIdentity(),
                    catalogue.locale(), actor.digest(), actor.version(), actor.revision(), actor.region(), actor.member());
        }
        @Override public String toString() { return "Authority[version=" + version + "]"; }
    }

    // Filter includes the cursor and lookup mode. Stable ascending ID and page size are fixed by HubQueries.
    private record Key(Authority authority, ReadScope scope, Filter filter, long generation) {}
    private record Entry(Object body, String tag, long expires) {}

    record Result(Object body, String tag, boolean hit) {
        Response response(String condition) {
            if (hit && tag != null && condition != null) {
                for (String token : condition.split(",")) {
                    var value = token.strip();
                    if (value.equals(tag) || value.equals("W/" + tag)) {
                        return Response.notModified().header("ETag", tag).build();
                    }
                }
            }
            var response = Response.ok(body);
            return (tag == null ? response : response.header("ETag", tag)).build();
        }
    }

    private final LinkedHashMap<Key, Entry> entries = new LinkedHashMap<>(16, 0.75f, true);
    private final HashMap<Key, CompletableFuture<Entry>> loading = new HashMap<>();
    private final LongSupplier nanos;
    private final int capacity;
    private final int maxBytes;

    public HubReadCache() {
        this(System::nanoTime, 256, 128 * 1024);
    }

    HubReadCache(LongSupplier nanos, int capacity, int maxBytes) {
        this.nanos = nanos;
        this.capacity = capacity;
        this.maxBytes = maxBytes;
    }

    public synchronized void discard(Digest session) {
        entries.keySet().removeIf(key -> key.authority.session.equals(session));
        loading.keySet().removeIf(key -> key.authority.session.equals(session));
    }

    Result layout(Authority authority, boolean refresh, Supplier<HubSchema.Layout> load) {
        return read(new Key(authority, null, null, 0), 300, refresh, load, () -> OptionalLong.of(0));
    }

    Result page(Authority authority, ReadScope scope, Filter filter, boolean refresh,
                Supplier<OptionalLong> generation, Supplier<HubResource.Page> load) {
        var policy = HubSchema.cachePolicy(scope.dataset());
        if (policy.seconds() == 0) return new Result(load.get(), null, false);
        Supplier<OptionalLong> current = policy.writable() ? generation : () -> OptionalLong.of(0);
        var before = current.get();
        if (before.isEmpty()) return new Result(load.get(), null, false);
        return read(new Key(authority, scope, filter, before.getAsLong()), policy.seconds(), refresh, load, current);
    }

    private Result read(Key key, int seconds, boolean refresh, Supplier<?> load, Supplier<OptionalLong> current) {
        // Keep provider calls outside the monitor. Only requests for the same authorized page share work.
        var pending = new CompletableFuture<Entry>();
        CompletableFuture<Entry> existing;
        synchronized (this) {
            var entry = entries.get(key);
            if (!refresh && entry != null && nanos.getAsLong() - entry.expires < 0) {
                return new Result(entry.body, entry.tag, true);
            }
            entries.remove(key);
            existing = loading.putIfAbsent(key, pending);
        }
        if (existing != null) {
            try {
                var shared = existing.join();
                return new Result(shared.body, shared.tag, false);
            } catch (CompletionException failure) {
                if (failure.getCause() instanceof RuntimeException cause) throw cause;
                throw failure;
            }
        }
        try {
            var body = load.get();
            // A write can start, finish or be recovered while the provider is reading.
            boolean valid = current.get().equals(OptionalLong.of(key.generation))
                    && HubSchema.JSON.writeValueAsBytes(body).length <= maxBytes;
            Entry entry;
            synchronized (this) {
                valid &= loading.remove(key, pending);
                long now = nanos.getAsLong();
                var tag = valid ? "\"" + UUID.randomUUID() + "\"" : null;
                entry = new Entry(body, tag, now + TimeUnit.SECONDS.toNanos(seconds));
                if (valid) {
                    entries.values().removeIf(previous -> now - previous.expires >= 0);
                    if (entries.size() == capacity) entries.pollFirstEntry();
                    entries.put(key, entry);
                }
            }
            pending.complete(entry);
            return new Result(entry.body, entry.tag, false);
        } catch (RuntimeException | Error failure) {
            synchronized (this) { loading.remove(key, pending); }
            pending.completeExceptionally(failure);
            throw failure;
        }
    }
}
