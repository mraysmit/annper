package dev.mars.annper.api;

import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Set;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.enums.ParameterIn;
import org.eclipse.microprofile.openapi.annotations.headers.Header;
import org.eclipse.microprofile.openapi.annotations.media.Content;
import org.eclipse.microprofile.openapi.annotations.media.Schema;
import org.eclipse.microprofile.openapi.annotations.parameters.Parameter;
import org.eclipse.microprofile.openapi.annotations.parameters.RequestBody;
import org.eclipse.microprofile.openapi.annotations.responses.APIResponse;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Stateless validation of scalar encodings before a client submits them to a business operation. */
@Path("/api/v1/values/validate")
public class ValueValidation {
    private static final int LIMIT = 16 * 1024;
    private static final String DECIMAL = "^-?(0|[1-9][0-9]*)([.][0-9]+)?$";
    private static final String INTEGER = "^(0|-?[1-9][0-9]*)$";
    private static final String INSTANT = "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,9})?Z$";
    private static final Set<String> FIELDS = Set.of("decimal", "integer", "date", "instant", "text", "flag");
    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY, DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .build();

    @Inject
    ApiProblems problems;

    // Use a tree at runtime to distinguish an omitted member from an explicit null and reject type coercion.
    @Schema(minProperties = 1, additionalProperties = Schema.False.class,
            description = "Omitted members remain absent. Explicit nulls remain null.")
    public record Values(
            @Schema(nullable = true, pattern = DECIMAL, maxLength = 128) String decimal,
            @Schema(nullable = true, pattern = INTEGER, maxLength = 20, description = "Signed 64-bit integer as text.") String integer,
            @Schema(nullable = true, format = "date") String date,
            @Schema(nullable = true, format = "date-time", pattern = INSTANT) String instant,
            @Schema(nullable = true) String text,
            @Schema(nullable = true) Boolean flag) {}

    @POST
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    @Operation(operationId = "validateValues", summary = "Validate scalar values without saving them",
            description = "Send up to 16384 bytes. This checks wire types only and does not access business records.")
    @Parameter(name = "X-Correlation-ID", in = ParameterIn.HEADER, schema = @Schema(format = "uuid", implementation = String.class))
    @RequestBody(required = true, content = @Content(mediaType = MediaType.APPLICATION_JSON,
            schema = @Schema(implementation = Values.class)))
    @APIResponse(responseCode = "200", description = "Validated values in their original representation",
            headers = @Header(name = "X-Correlation-ID", schema = @Schema(implementation = String.class, format = "uuid")),
            content = @Content(mediaType = MediaType.APPLICATION_JSON, schema = @Schema(implementation = Values.class)))
    @APIResponse(responseCode = "400", description = "Malformed JSON or unexpected object shape",
            headers = @Header(name = "X-Correlation-ID", schema = @Schema(implementation = String.class, format = "uuid")),
            content = @Content(mediaType = Problem.MEDIA, schema = @Schema(implementation = Problem.class)))
    @APIResponse(responseCode = "422", description = "One or more fields failed validation",
            headers = @Header(name = "X-Correlation-ID", schema = @Schema(implementation = String.class, format = "uuid")),
            content = @Content(mediaType = Problem.MEDIA, schema = @Schema(implementation = Problem.class)))
    @APIResponse(responseCode = "default", description = "Body too large (413), unsupported media (415) or other error",
            headers = @Header(name = "X-Correlation-ID", schema = @Schema(implementation = String.class, format = "uuid")),
            content = @Content(mediaType = Problem.MEDIA, schema = @Schema(implementation = Problem.class)))
    public Response validate(InputStream body) throws IOException {
        byte[] bytes = body.readNBytes(LIMIT + 1);
        if (bytes.length > LIMIT) return problems.oversized();
        JsonNode values;
        try {
            values = JSON.readTree(bytes);
        } catch (JacksonException malformed) {
            return problems.malformed();
        }
        if (values == null || !values.isObject() || values.isEmpty() || !FIELDS.containsAll(values.propertyNames())) {
            return problems.malformed();
        }
        var issues = new ArrayList<Problem.Issue>();
        for (var field : values.properties()) {
            if (!valid(field.getKey(), field.getValue())) {
                issues.add(new Problem.Issue("/" + field.getKey(), "invalid-" + field.getKey(),
                        "Expected " + expected(field.getKey()) + "."));
            }
        }
        if (!issues.isEmpty()) return problems.invalid(issues);
        return Response.ok(values).header("Cache-Control", "no-store").build();
    }

    private static boolean valid(String field, JsonNode value) {
        if (value.isNull()) return true;
        if (field.equals("flag")) return value.isBoolean();
        if (!value.isString()) return false;
        String text = value.asString();
        try {
            return switch (field) {
                case "decimal" -> text.length() <= 128 && text.matches(DECIMAL) && new BigDecimal(text).scale() >= 0;
                case "integer" -> text.length() <= 20 && text.matches(INTEGER) && Long.toString(Long.parseLong(text)).equals(text);
                case "date" -> text.length() == 10 && LocalDate.parse(text).toString().equals(text);
                case "instant" -> text.matches(INSTANT) && OffsetDateTime.parse(text).getOffset().getTotalSeconds() == 0;
                case "text" -> true;
                default -> false;
            };
        } catch (NumberFormatException | DateTimeParseException invalid) {
            return false;
        }
    }

    private static String expected(String field) {
        return switch (field) {
            case "decimal" -> "a decimal string without an exponent";
            case "integer" -> "a signed 64-bit integer string";
            case "date" -> "a calendar date in YYYY-MM-DD format";
            case "instant" -> "a UTC timestamp ending in Z";
            case "flag" -> "a Boolean";
            default -> "text";
        };
    }
}
