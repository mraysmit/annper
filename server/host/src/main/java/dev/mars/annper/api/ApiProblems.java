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
