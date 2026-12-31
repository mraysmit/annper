package dev.mars.annper.api;

import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.RequestContext;
import dev.mars.annper.values.SubjectId;
import io.vertx.core.http.HttpMethod;
import io.vertx.ext.web.RoutingContext;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import java.util.List;
import java.util.Optional;
import org.eclipse.microprofile.config.inject.ConfigProperty;

@RequestScoped
class MutationGuard {
    @Inject RoutingContext http;
    @ConfigProperty(name = "annper.session.origin") Optional<String> origin;

    RequestContext check(SubjectId actor) {
        if (!validChange()) throw new SecurityException();
        return new RequestContext(actor, CorrelationId.keepOrCreate(http.response().headers().get("X-Correlation-ID")));
    }

    private boolean validChange() {
        var headers = http.request().headers();
        return origin.filter(expected -> List.of(expected).equals(headers.getAll("Origin"))
                && List.of(expected + "/").equals(headers.getAll("Referer"))
                && List.of("change").equals(headers.getAll("X-Annper-CSRF"))).isPresent();
    }

    /** The activity hint can extend a bound session only. It never grants access or replaces the change guard. */
    boolean userActivity() {
        var headers = http.request().headers();
        if (!List.of("input").equals(headers.getAll("X-Annper-Activity"))) return false;
        if (!HttpMethod.GET.equals(http.request().method())) return validChange();
        // Browsers may omit Origin on a same-origin GET.
        var origins = headers.getAll("Origin");
        return origin.filter(expected -> List.of(expected + "/").equals(headers.getAll("Referer"))
                && (origins.isEmpty() || List.of(expected).equals(origins))).isPresent();
    }
}
