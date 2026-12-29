package dev.mars.annper.host;

import dev.mars.annper.startup.Settings;
import dev.mars.annper.access.SessionStore;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.SubjectId;
import io.quarkus.security.identity.SecurityIdentity;
import jakarta.ws.rs.CookieParam;
import org.eclipse.microprofile.jwt.JsonWebToken;
import io.quarkus.oidc.OidcSession;
import io.quarkus.oidc.OidcConfigurationMetadata;
import jakarta.ws.rs.core.UriBuilder;
import java.util.Optional;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import io.quarkus.security.Authenticated;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.Response;
import java.net.URI;
import java.util.List;
import org.eclipse.microprofile.openapi.annotations.Operation;

/** Browser navigation only. Application membership and Studio permissions are checked separately. */
@Path("/auth")
@Authenticated
public class BrowserSignIn {
    @Inject Settings settings;
    @Inject SecurityIdentity identity;
    @Inject SessionStore sessions;
    @Inject OidcSession session;
    @Inject OidcConfigurationMetadata metadata;
    @ConfigProperty(name = "quarkus.oidc.client-id") Optional<String> clientId;

    @GET
    @Path("/login")
    @Operation(hidden = true)
    public Response login(@CookieParam("q_session") String handle) {
        if (handle == null || !(identity.getPrincipal() instanceof JsonWebToken token) || token.getSubject() == null) {
            return unauthorized();
        }
        SubjectId subject;
        try {
            subject = new SubjectId(token.getSubject());
        } catch (IllegalArgumentException invalid) {
            return unauthorized();
        }
        if (!sessions.bind(Digest.of(handle), Digest.of(subject.value()))) return unauthorized();
        return Response.status(303).header("Location", "/workspace/").header("Cache-Control", "no-store").build();
    }

    private static Response unauthorized() {
        return Response.status(401).header("Cache-Control", "no-store").build();
    }

    @POST
    @Path("/logout")
    @Operation(hidden = true)
    public Uni<Response> logout(@Context HttpHeaders headers) {
        // A cross-site form cannot supply the custom header. Reject absent or multiple origins as well.
        var origin = settings.session().orElseThrow().origin();
        if (!List.of(origin).equals(headers.getRequestHeader("Origin"))
                || !sameOrigin(origin, headers.getRequestHeader("Referer"))
                || !List.of("logout").equals(headers.getRequestHeader("X-Annper-CSRF"))) {
            return Uni.createFrom().item(Response.status(403).build());
        }
        var response = Response.noContent();
        if ("end".equals(headers.getHeaderString("X-Annper-Provider")) && metadata.getEndSessionUri() != null) {
            var endpoint = URI.create(metadata.getEndSessionUri());
            if ("https".equals(endpoint.getScheme()) || "127.0.0.1".equals(endpoint.getHost())) {
                // Let the provider confirm termination. The browser never receives an ID token.
                var logout = UriBuilder.fromUri(endpoint).queryParam("client_id", clientId.orElseThrow())
                        .queryParam("post_logout_redirect_uri", origin + "/workspace/").build();
                response = Response.ok(java.util.Map.of("location", logout.toString()), "application/json");
            }
        }
        return session.logout().replaceWith(response.header("Cache-Control", "no-store").build());
    }

    private static boolean sameOrigin(String origin, List<String> referrers) {
        if (referrers == null || referrers.size() != 1) return false;
        try {
            var source = URI.create(referrers.getFirst());
            return origin.equals(source.getScheme() + "://" + source.getRawAuthority());
        } catch (IllegalArgumentException malformed) {
            return false;
        }
    }
}
