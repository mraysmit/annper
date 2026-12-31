package dev.mars.annper.api;

import dev.mars.annper.definition.ApplicationCatalogue;
import dev.mars.annper.definition.PolicyDraft;
import dev.mars.annper.release.DefinitionVersion;
import dev.mars.annper.release.ReleaseStore;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.RequestContext;
import jakarta.inject.Singleton;

/** Internal handoff from Studio after review. Change-area approval and author identity remain Studio's responsibility. */
@Singleton
class DefinitionReleases {
    private final ApplicationCatalogue catalogue;
    private final ReleaseStore store;

    DefinitionReleases(ApplicationCatalogue catalogue, ReleaseStore store) {
        this.catalogue = catalogue;
        this.store = store;
    }

    PolicyDraft.Compiled compile(String source) {
        return PolicyDraft.compileBundle(catalogue, source);
    }

    DefinitionVersion storeApproved(String source, Digest reviewed, RequestContext by) {
        var compiled = compile(source);
        if (!compiled.digest().equals(reviewed)) throw new IllegalArgumentException("Definition changed after review");
        return store.add(catalogue.provider().application(), compiled.content(), by);
    }

    /** Validate against the current catalogue again. A competing activation makes the save fail. */
    boolean publish(int number, Digest reviewed, long expectedRevision, String reason, RequestContext by) {
        var application = catalogue.provider().application();
        var publication = store.publication(application);
        if (publication.revision() != expectedRevision) return false;
        var stored = store.version(application, number).orElseThrow(() -> new IllegalArgumentException("Missing version"));
        var compiled = compile(stored.content());
        if (!application.equals(stored.application()) || !compiled.content().equals(stored.content())
                || !compiled.digest().equals(stored.digest()) || !compiled.digest().equals(reviewed)) {
            throw new IllegalArgumentException("Unverified definition");
        }
        return store.save(publication.publish(number), reason, by);
    }
}
