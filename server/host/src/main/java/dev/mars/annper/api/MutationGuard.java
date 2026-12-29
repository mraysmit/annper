package dev.mars.annper.api;

import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.RequestContext;
import dev.mars.annper.values.SubjectId;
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
        var headers = http.request().headers();
        String expected = origin.orElseThrow(SecurityException::new);
        if (!List.of(expected).equals(headers.getAll("Origin"))
                || !List.of(expected + "/").equals(headers.getAll("Referer"))
                || !List.of("change").equals(headers.getAll("X-Annper-CSRF"))) throw new SecurityException();
        return new RequestContext(actor, CorrelationId.keepOrCreate(http.response().headers().get("X-Correlation-ID")));
    }
}
