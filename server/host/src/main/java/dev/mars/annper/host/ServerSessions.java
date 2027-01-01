package dev.mars.annper.host;

import dev.mars.annper.access.SessionStore;
import dev.mars.annper.api.HubReadCache;
import dev.mars.annper.startup.Settings;
import dev.mars.annper.values.Digest;
import io.quarkus.oidc.AuthorizationCodeTokens;
import io.quarkus.oidc.OidcRequestContext;
import io.quarkus.oidc.OidcTenantConfig;
import io.quarkus.oidc.TokenStateManager;
import io.quarkus.oidc.runtime.DefaultTokenStateManager;
import io.quarkus.runtime.StartupEvent;
import io.quarkus.security.AuthenticationFailedException;
import io.smallrye.mutiny.Uni;
import io.vertx.ext.web.RoutingContext;
import jakarta.annotation.Priority;
import jakarta.enterprise.event.Observes;
import jakarta.enterprise.inject.Alternative;
import jakarta.inject.Singleton;
import java.net.URI;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.regex.Pattern;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/** Keep Quarkus's encrypted ID token on the server. The cookie contains only a random lookup handle. */
@Alternative
@Priority(1)
@Singleton
public class ServerSessions implements TokenStateManager {
    private static final Pattern HANDLE = Pattern.compile("[A-Za-z0-9_-]{43}");
    private final SecureRandom random = new SecureRandom();
    private final TokenStateManager codec = new DefaultTokenStateManager();
    private final SessionStore store;
    private final Settings settings;
    private final HubReadCache cache;

    ServerSessions(SessionStore store, Settings settings, HubReadCache cache) {
        this.store = store;
        this.settings = settings;
        this.cache = cache;
    }

    void validate(@Observes StartupEvent event, @ConfigProperty(name = "quarkus.oidc.tenant-enabled") boolean enabled) {
        if (!enabled) return;
        var limits = limits();
        var origin = URI.create(limits.origin());
        if (!"https".equals(origin.getScheme()) || origin.getHost() == null || origin.getUserInfo() != null
                || !limits.origin().equals("https://" + origin.getRawAuthority())) {
            throw new IllegalArgumentException("annper.session.origin must be an HTTPS origin");
        }
        if (limits.idle().toMillis() < 1 || limits.absolute().toMillis() < limits.idle().toMillis()) {
            throw new IllegalArgumentException("Invalid annper.session idle or absolute lifetime");
        }
    }

    private Settings.Session limits() {
        return settings.session().orElseThrow(() -> new IllegalStateException("annper.session settings are required"));
    }

    @Override
    public Uni<String> createTokenState(RoutingContext context, OidcTenantConfig config,
                                        AuthorizationCodeTokens tokens, OidcRequestContext<String> request) {
        var limits = limits();
        var state = config.tokenStateManager();
        if (!state.encryptionRequired() || state.splitTokens() || !config.authentication().cookieForceSecure()) {
            throw new AuthenticationFailedException();
        }
        return codec.createTokenState(context, config, tokens, request).flatMap(encrypted -> request.runBlocking(() -> {
            byte[] bytes = new byte[32];
            random.nextBytes(bytes);
            var handle = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
            store.removeExpired();
            store.create(Digest.of(handle), encrypted, limits.idle(), limits.absolute());
            return handle;
        }));
    }

    @Override
    public Uni<AuthorizationCodeTokens> getTokens(RoutingContext context, OidcTenantConfig config, String handle,
                                                 OidcRequestContext<AuthorizationCodeTokens> request) {
        if (!HANDLE.matcher(handle).matches()) return Uni.createFrom().failure(new AuthenticationFailedException());
        return Uni.createFrom().item(() -> store.lookup(Digest.of(handle)).orElseThrow(AuthenticationFailedException::new))
                .runSubscriptionOn(io.smallrye.mutiny.infrastructure.Infrastructure.getDefaultWorkerPool())
                .flatMap(encrypted -> codec.getTokens(context, config, encrypted, request));
    }

    @Override
    public Uni<Void> deleteTokens(RoutingContext context, OidcTenantConfig config, String handle,
                                  OidcRequestContext<Void> request) {
        if (handle == null || !HANDLE.matcher(handle).matches()) return Uni.createFrom().voidItem();
        return request.runBlocking(() -> {
            var session = Digest.of(handle);
            store.revoke(session);
            cache.discard(session);
            return null;
        });
    }
}
