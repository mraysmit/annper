package dev.mars.annper.api;

import dev.mars.annper.definition.ApplicationCatalogue;
import dev.mars.annper.definition.PolicyDraft;
import dev.mars.annper.access.ApplicationPolicy.Membership;
import dev.mars.annper.access.BusinessPolicy.Command;
import dev.mars.annper.access.BusinessPolicy.ReadScope;
import dev.mars.annper.changes.ChangeSet;
import dev.mars.annper.release.ReleaseStore;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.SubjectId;
import io.quarkus.security.AuthenticationFailedException;
import io.quarkus.security.identity.SecurityIdentity;
import jakarta.inject.Inject;
import jakarta.inject.Singleton;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.eclipse.microprofile.jwt.JsonWebToken;

/** One fresh authorization decision per operation. Never take subject, roles or row scope from a request. */
@Singleton
class PublishedAccess {
    @Inject SecurityIdentity identity;
    @Inject ReleaseStore releases;
    @Inject ApplicationCatalogue catalogue;
    @Inject Binding binding;

    interface Binding { boolean verified(SubjectId subject); }

    @Singleton
    static class BrowserBinding implements Binding {
        @Inject dev.mars.annper.access.SessionStore sessions;
        @Inject io.vertx.ext.web.RoutingContext http;
        @Inject MutationGuard guard;

        @Override
        public boolean verified(SubjectId subject) {
            var cookie = http.request().getCookie("q_session");
            if (cookie == null) return false;
            var handle = Digest.of(cookie.getValue());
            var owner = Digest.of(subject.value());
            return guard.userActivity() ? sessions.renew(handle, owner) : sessions.belongsTo(handle, owner);
        }
    }

    record Access(SubjectId subject, String region, Membership member, Digest digest, long revision,
                  int version, String content) {
        boolean editor() {
            return dev.mars.annper.access.BusinessPolicy.editor(member, region);
        }
        @Override public String toString() { return "PublishedAccess[version=" + version + "]"; }
    }

    Optional<Access> current() {
        var subject = subject();
        Object region = ((JsonWebToken) identity.getPrincipal()).getClaim("region");
        return resolve(catalogue, releases, subject, region instanceof String value ? value : null);
    }

    SubjectId subject() {
        if (identity.isAnonymous() || !(identity.getPrincipal() instanceof JsonWebToken token)
                || token.getSubject() == null) throw new AuthenticationFailedException();
        SubjectId subject;
        try {
            subject = new SubjectId(token.getSubject());
        } catch (IllegalArgumentException invalid) {
            throw new AuthenticationFailedException();
        }
        if (!binding.verified(subject)) throw new AuthenticationFailedException();
        return subject;
    }

    static Optional<Access> resolve(ApplicationCatalogue catalogue, ReleaseStore releases,
                                    SubjectId subject, String region) {
        var application = catalogue.provider().application();
        return releases.published(application).flatMap(published -> {
            var definition = published.definition();
            if (!application.equals(definition.application()) || published.revision() < 1
                    || !definition.digest().equals(Digest.of(definition.content()))) {
                throw new IllegalArgumentException("Invalid published definition");
            }
            var policy = PolicyDraft.compileDefinition(catalogue, definition.content());
            return Optional.ofNullable(policy.members().get(subject)).map(member ->
                    new Access(subject, region, member, definition.digest(), published.revision(),
                            definition.number(), definition.content()));
        });
    }

    Access require(ApplicationId application, Digest expected) {
        var access = current().orElseThrow(SecurityException::new);
        if (!catalogue.provider().application().equals(application) || !access.digest().equals(expected)) {
            throw new SecurityException("Application or version unavailable");
        }
        return access;
    }

    ReadScope authorizeRead(ApplicationId application, Digest expected, String dataset, Set<String> fields,
                            Set<String> referenced) {
        var access = require(application, expected);
        return catalogue.business().read(access.member(), access.region(), dataset, fields, referenced);
    }

    ChangeSet authorizeChanges(ApplicationId application, Digest expected, String dataset, List<ChangeSet.Edit> edits) {
        var access = require(application, expected);
        var batch = List.copyOf(edits);
        for (var edit : batch) {
            var command = switch (edit.action()) {
                case INSERT -> Command.INSERT;
                case UPDATE -> Command.UPDATE;
                case DELETE -> Command.DELETE;
            };
            catalogue.business().checkChange(access.member(), access.region(), dataset, command, edit.fields().keySet());
        }
        return new ChangeSet(access.region(), batch);
    }
}
