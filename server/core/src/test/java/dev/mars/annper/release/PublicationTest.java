package dev.mars.annper.release;

import static dev.mars.annper.release.PublicationState.APPROVED;
import static dev.mars.annper.release.PublicationState.PUBLISHED;
import static dev.mars.annper.release.PublicationState.RETIRED;
import static dev.mars.annper.release.PublicationState.SUPERSEDED;
import static dev.mars.annper.release.PublicationState.WITHDRAWN;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import dev.mars.annper.values.ApplicationId;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class PublicationTest {

    @Test
    void publishingSupersedesThePublishedVersion() {
        var next = publication(Map.of(1, PUBLISHED, 2, APPROVED)).publish(2);
        assertEquals(Map.of(1, SUPERSEDED, 2, PUBLISHED), next.versions());
        assertEquals(Optional.of(2), next.active());
        assertEquals(7, next.revision(), "the copy keeps the revision it was read at");
    }

    @Test
    void rollingBackWithdrawsTheFailedVersion() {
        assertEquals(Map.of(1, PUBLISHED, 2, WITHDRAWN), publication(Map.of(1, SUPERSEDED, 2, PUBLISHED)).rollBackTo(1).versions());
    }

    @Test
    void aWithdrawnVersionCanOnlyBeRetired() {
        var publication = publication(Map.of(1, WITHDRAWN));
        assertThrows(IllegalStateException.class, () -> publication.publish(1));
        assertThrows(IllegalStateException.class, () -> publication.rollBackTo(1));
        assertEquals(Map.of(1, RETIRED), publication.retire(1).versions());
    }

    @Test
    void anUnapprovedMoveIsRejected() {
        var publication = publication(Map.of(1, PUBLISHED, 2, SUPERSEDED, 3, APPROVED));
        assertThrows(IllegalStateException.class, () -> publication.publish(2), "a superseded version needs a rollback");
        assertThrows(IllegalStateException.class, () -> publication.rollBackTo(3), "an approved version was never published");
        assertThrows(IllegalStateException.class, () -> publication.withdraw(2));
        assertThrows(IllegalStateException.class, () -> publication.publish(4), "there is no version 4");
    }

    private static Publication publication(Map<Integer, PublicationState> versions) {
        return new Publication(new ApplicationId("ops"), 7, versions);
    }
}
