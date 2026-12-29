package dev.mars.annper.access;

import dev.mars.annper.values.Digest;
import java.time.Duration;
import java.util.Optional;

/** Shared server sessions. Only a digest of the browser handle crosses the store boundary. */
public interface SessionStore {
    /** A collision must fail without replacing an existing session. */
    void create(Digest handle, String encryptedState, Duration idle, Duration absolute);

    /** Bind only after the provider identity has been verified on the login return. */
    boolean bind(Digest handle, Digest subject);
    boolean belongsTo(Digest handle, Digest subject);

    /** Checks both deadlines and renews only the idle deadline, atomically against revocation. */
    Optional<String> resume(Digest handle);

    void revoke(Digest handle);

    int removeExpired();
}
