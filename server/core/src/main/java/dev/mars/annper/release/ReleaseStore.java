package dev.mars.annper.release;

import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.RequestContext;
import java.util.List;
import java.util.Optional;

/** Keeps compiled versions and their publication state. Each method is one transaction. */
public interface ReleaseStore {

    /** Keeps an approved version under the application's next number. */
    DefinitionVersion add(ApplicationId application, String content, RequestContext by);

    Optional<DefinitionVersion> version(ApplicationId application, int number);

    /** A single snapshot for new requests. A superseded definition cannot supply current permissions. */
    record Published(long revision, DefinitionVersion definition) {}

    Optional<Published> published(ApplicationId application);

    /** The current state. An application without versions has revision 0 and no versions. */
    Publication publication(ApplicationId application);

    /**
     * Saves the changed states and records each change, unless somebody else saved after this publication was read.
     *
     * @return false if nothing was saved because the publication is out of date
     */
    boolean save(Publication changed, String reason, RequestContext by);

    /** The latest state changes, newest first. */
    List<ReleaseEvent> history(ApplicationId application, int limit);
}
