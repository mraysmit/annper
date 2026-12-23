package dev.mars.annper.values;

/**
 * The platform database did not answer. If this happens while a change is being saved, the change may or may not have
 * been kept, so read the current state before trying again.
 */
public final class StoreUnavailable extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public StoreUnavailable(Throwable cause) {
        super("The platform database is unavailable", cause);
    }
}
