package dev.mars.annper.release;

import java.util.Set;

/** The state of one compiled version (design section 11.2). Drafts are not versions yet. They belong to authoring. */
public enum PublicationState {
    APPROVED, PUBLISHED, SUPERSEDED, WITHDRAWN, RETIRED;

    /** Whether new work may start under this version. A superseded version still serves screens that are already open. */
    public boolean admitsWork() {
        return this == PUBLISHED || this == SUPERSEDED;
    }

    boolean canBecome(PublicationState next) {
        return switch (this) {
            case APPROVED -> next == PUBLISHED;
            case PUBLISHED -> Set.of(SUPERSEDED, WITHDRAWN, RETIRED).contains(next);
            case SUPERSEDED -> next == PUBLISHED || next == RETIRED;
            case WITHDRAWN -> next == RETIRED;
            case RETIRED -> false;
        };
    }
}
