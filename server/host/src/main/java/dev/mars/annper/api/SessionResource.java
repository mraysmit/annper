package dev.mars.annper.api;

import dev.mars.annper.definition.ApplicationCatalogue;
import dev.mars.annper.definition.HubSchema;
import dev.mars.annper.values.StoreUnavailable;
import io.quarkus.security.AuthenticationFailedException;
import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.List;
import java.util.Map;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.enums.ParameterIn;
import org.eclipse.microprofile.openapi.annotations.headers.Header;
import org.eclipse.microprofile.openapi.annotations.media.Content;
import org.eclipse.microprofile.openapi.annotations.media.Schema;
import org.eclipse.microprofile.openapi.annotations.parameters.Parameter;
import org.eclipse.microprofile.openapi.annotations.responses.APIResponse;

/** Resolve display permissions again on every request, including requests with an existing session. */
@Path("/api/v1/session")
public class SessionResource {
    @Inject PublishedAccess access;
    @Inject ApplicationCatalogue catalogue;
    @Inject ApiProblems problems;

    @Schema(requiredProperties = {"subject", "locale", "applications"})
    public record SessionView(String subject, String locale, List<ApplicationView> applications) {}

    @Schema(requiredProperties = {"id", "definitionVersion", "revision", "screens"})
    public record ApplicationView(String id, @Schema(pattern = "^[0-9a-f]{64}$") String definitionVersion,
                                  @Schema(pattern = "^[1-9][0-9]*$") String revision, List<ScreenView> screens) {}

    @Schema(requiredProperties = {"id", "options"})
    public record ScreenView(String id, List<String> options) {}

    @GET
    @Produces(MediaType.APPLICATION_JSON)
    @Operation(operationId = "readSession", summary = "Read the signed-in user's published display options",
            description = "Requires the same-origin browser session. Display options grant no data or command access.")
    @Parameter(name = "X-Correlation-ID", in = ParameterIn.HEADER, schema = @Schema(format = "uuid", implementation = String.class))
    @APIResponse(responseCode = "200", description = "Current application membership and visible options",
            headers = @Header(name = "X-Correlation-ID", schema = @Schema(implementation = String.class, format = "uuid")),
            content = @Content(mediaType = MediaType.APPLICATION_JSON, schema = @Schema(implementation = SessionView.class)))
    @APIResponse(responseCode = "default", description = "Sign in required (401), no application (403) or unavailable (503)",
            headers = @Header(name = "X-Correlation-ID", schema = @Schema(implementation = String.class, format = "uuid")),
            content = @Content(mediaType = Problem.MEDIA, schema = @Schema(implementation = Problem.class)))
    public Response read() {
        var application = catalogue.provider().application();
        try {
            var current = access.current();
            if (current.isEmpty()) return problems.noApplication();
            var published = current.orElseThrow();
            boolean legacy = !HubSchema.JSON.readTree(published.content()).has("layout");
            var screens = published.member().options().entrySet().stream()
                    .filter(entry -> legacy || catalogue.business().canRead(published.member(), published.region(), entry.getKey()))
                    .filter(entry -> !entry.getValue().isEmpty()).sorted(Map.Entry.comparingByKey())
                    .map(entry -> new ScreenView(entry.getKey(), entry.getValue().stream()
                            .filter(name -> legacy || published.editor() || !HubSchema.MUTATIONS.contains(name)).sorted().toList()))
                    .filter(screen -> !screen.options().isEmpty()).toList();
            var view = new ApplicationView(application.value(), published.digest().value(),
                    Long.toString(published.revision()), screens);
            return Response.ok(new SessionView(published.subject().value(), catalogue.locale(), List.of(view)))
                    .header("Cache-Control", "no-store").build();
        } catch (AuthenticationFailedException invalid) {
            return problems.signInRequired();
        } catch (IllegalArgumentException | StoreUnavailable failure) {
            return problems.unavailable();
        }
    }
}
