package annper.trial;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.regex.Pattern;

import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.eclipse.microprofile.openapi.annotations.media.Content;
import org.eclipse.microprofile.openapi.annotations.media.Schema;
import org.eclipse.microprofile.openapi.annotations.parameters.RequestBody;
import org.eclipse.microprofile.openapi.annotations.responses.APIResponse;
import tools.jackson.databind.JsonNode;

/** Loopback-only contract experiment. No access to business data or persistence. */
@Path("/api/v1/trial/order-values")
@Consumes(MediaType.APPLICATION_JSON)
@Produces(MediaType.APPLICATION_JSON)
public class WireProbe {
    private static final String MONEY = "^[0-9]{1,17}([.][0-9]{1,2})?$";
    private static final Pattern AMOUNT = Pattern.compile(MONEY);

    public record OrderValues(
            @Schema(required = true, pattern = MONEY) String amount,
            @Schema(required = true, format = "date") String orderDate) {}

    public record Problem(
            @Schema(required = true, enumeration = {"amount", "orderDate"}) String field,
            @Schema(required = true, enumeration = {"invalid_value"}) String code) {}

    @POST
    @RequestBody(required = true, content = @Content(schema = @Schema(implementation = OrderValues.class)))
    @APIResponse(responseCode = "200", content = @Content(schema = @Schema(implementation = OrderValues.class)))
    @APIResponse(responseCode = "422", content = @Content(schema = @Schema(implementation = Problem.class)))
    public Response roundTrip(JsonNode input) {
        // A JSON number may already have lost precision in the client.
        if (input == null || !input.path("amount").isString()) return invalid("amount");
        String decimal = input.path("amount").stringValue();
        if (!AMOUNT.matcher(decimal).matches()) {
            return invalid("amount");
        }
        if (!input.path("orderDate").isString() || input.path("orderDate").stringValue().length() != 10) {
            return invalid("orderDate");
        }
        try {
            var date = LocalDate.parse(input.path("orderDate").stringValue());
            var amount = new BigDecimal(decimal).setScale(2);
            return Response.ok(new OrderValues(amount.toPlainString(), date.toString())).build();
        } catch (DateTimeParseException invalidDate) {
            return invalid("orderDate");
        }
    }

    private Response invalid(String field) {
        return Response.status(422).entity(new Problem(field, "invalid_value")).build();
    }
}
