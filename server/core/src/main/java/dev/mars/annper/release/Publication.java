package dev.mars.annper.release;

import dev.mars.annper.values.ApplicationId;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

/**
 * The state of every version of one application. At most one version is published.
 *
 * <p>Each method returns a changed copy for {@link ReleaseStore#save}. The copy keeps the revision it was read at, so the
 * store can refuse it if somebody else released in the meantime.
 */
public record Publication(ApplicationId application, long revision, Map<Integer, PublicationState> versions) {

    public Publication {
        versions = Map.copyOf(versions);
        if (versions.values().stream().filter(state -> state == PublicationState.PUBLISHED).count() > 1) {
            throw new IllegalArgumentException("Only one version of " + application + " can be published");
        }
    }

    /** The published version, if there is one. */
    public Optional<Integer> active() {
        return versions.entrySet().stream()
                .filter(version -> version.getValue() == PublicationState.PUBLISHED)
                .map(Map.Entry::getKey).findFirst();
    }

    /** Publishes an approved version. The version it replaces is superseded. */
    public Publication publish(int version) {
        return activate(version, PublicationState.APPROVED, PublicationState.SUPERSEDED);
    }

    /** Publishes a superseded version again. The failed version it replaces is withdrawn. */
    public Publication rollBackTo(int version) {
        return activate(version, PublicationState.SUPERSEDED, PublicationState.WITHDRAWN);
    }

    public Publication withdraw(int version) {
        return move(Map.of(version, PublicationState.WITHDRAWN));
    }

    public Publication retire(int version) {
        return move(Map.of(version, PublicationState.RETIRED));
    }

    private Publication activate(int version, PublicationState required, PublicationState replaced) {
        if (versions.get(version) != required) {
            throw new IllegalStateException("Version " + version + " of " + application + " is " + versions.get(version)
                    + ", not " + required);
        }
        var changes = new HashMap<Integer, PublicationState>();
        active().ifPresent(current -> changes.put(current, replaced));
        changes.put(version, PublicationState.PUBLISHED);
        return move(changes);
    }

    private Publication move(Map<Integer, PublicationState> changes) {
        var next = new HashMap<>(versions);
        changes.forEach((version, state) -> {
            var current = next.put(version, state);
            if (current == null || !current.canBecome(state)) {
                throw new IllegalStateException("Version " + version + " of " + application + " cannot change from "
                        + current + " to " + state);
            }
        });
        return new Publication(application, revision, next);
    }
}
