package dev.mars.annper.api;

import io.vertx.ext.web.RoutingContext;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.List;
import org.jboss.resteasy.reactive.server.ServerExceptionMapper;

/** Uses the same ID the HTTP filter assigned before dispatch. Never serialize an exception or request body. */
@RequestScoped
public class ApiProblems {
    @Inject
    RoutingContext context;

    Response invalid(List<Problem.Issue> issues) {
        return response(422, "invalid-values", "Invalid values", "Correct the indicated fields.", issues);
    }

    Response malformed() {
        return response(400, "invalid-request", "Invalid request", "Send one JSON object with supported fields.", List.of());
    }

    Response oversized() {
        return response(413, "request-too-large", "Request too large", "The request exceeds the size limit.", List.of());
    }

    Response signInRequired() {
        return response(401, "sign-in-required", "Sign in required", "Sign in to continue.", List.of());
    }

    Response noApplication() {
        return response(403, "no-application", "Access denied", "No application is available to you.", List.of());
    }

    Response unavailable() {
        return response(503, "application-unavailable", "Application unavailable",
                "Application access could not be checked.", List.of());
    }

    @ServerExceptionMapper
    public Response anonymous(io.quarkus.security.AuthenticationFailedException failure) {
        return signInRequired();
    }

    @ServerExceptionMapper
    public Response denied(SecurityException failure) {
        return response(403, "access-denied", "Access denied", "You cannot perform this operation.", List.of());
    }

    @ServerExceptionMapper
    public Response changed(java.util.ConcurrentModificationException failure) {
        return response(409, "stale-version", "Version changed", "Reload the current version before continuing.", List.of());
    }

    @ServerExceptionMapper
    public Response rejected(IllegalArgumentException failure) {
        var message = failure.getMessage();
        String path = message != null && message.matches("/[a-zA-Z0-9/_-]{1,128}: .*")
                ? message.substring(0, message.indexOf(':')) : "/";
        return response(422, "invalid-request", "Invalid request", "Check the submitted values.",
                List.of(new Problem.Issue(path, "invalid", "Invalid or unsupported value.")));
    }

    @ServerExceptionMapper
    public Response outage(dev.mars.annper.values.StoreUnavailable failure) {
        return unavailable();
    }

    @ServerExceptionMapper
    public Response unavailableState(IllegalStateException failure) {
        return unavailable();
    }

    @ServerExceptionMapper
    public Response http(WebApplicationException failure) {
        int status = failure.getResponse().getStatus();
        return switch (status) {
            case 400 -> malformed();
            case 404 -> response(404, "not-found", "Not found", "The requested resource was not found.", List.of());
            case 405 -> Response.fromResponse(response(405, "method-not-allowed", "Method not allowed",
                    "Use a supported HTTP method.", List.of())).allow(failure.getResponse().getAllowedMethods()).build();
            case 415 -> response(415, "unsupported-media-type", "Unsupported media type",
                    "Send the request as application/json.", List.of());
            default -> response(status, "request-failed", "Request failed", "The request could not be completed.", List.of());
        };
    }

    private Response response(int status, String code, String title, String detail, List<Problem.Issue> issues) {
        var id = context.response().headers().get("X-Correlation-ID");
        var problem = new Problem("urn:annper:problem:" + code, status, code, title, detail, id, false,
                status >= 500 ? "unknown" : "rejected", issues);
        return Response.status(status).type(Problem.MEDIA).header("Cache-Control", "no-store").entity(problem).build();
    }
}
