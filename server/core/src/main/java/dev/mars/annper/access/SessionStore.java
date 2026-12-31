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

    /** Authenticate requests, including background checks, without extending either deadline. */
    Optional<String> lookup(Digest handle);

    /** Verify the binding and renew only the idle deadline, atomically against expiry and revocation. */
    boolean renew(Digest handle, Digest subject);

    void revoke(Digest handle);

    int removeExpired();
}
