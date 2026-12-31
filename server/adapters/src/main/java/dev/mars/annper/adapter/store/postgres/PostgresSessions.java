package dev.mars.annper.adapter.store.postgres;

import dev.mars.annper.access.SessionStore;
import dev.mars.annper.values.Digest;
import java.time.Duration;
import java.util.Optional;
import javax.sql.DataSource;

/** Every host uses the same database clock. Expired rows are unusable even before cleanup. */
public final class PostgresSessions implements SessionStore {
    private final Database database;

    public PostgresSessions(DataSource source) {
        database = new Database(source);
    }

    @Override
    public void create(Digest handle, String encryptedState, Duration idle, Duration absolute) {
        if (idle.toMillis() < 1 || idle.compareTo(absolute) > 0 || encryptedState.isBlank()) {
            throw new IllegalArgumentException("Invalid session state or lifetime");
        }
        database.transaction(sql -> sql.update("""
                insert into web_session(handle_digest, encrypted_state, idle_ms, expires_at, absolute_expiry)
                values (?, ?, ?, statement_timestamp() + ? * interval '1 millisecond',
                        statement_timestamp() + ? * interval '1 millisecond')
                """, handle.value(), encryptedState, idle.toMillis(), idle.toMillis(), absolute.toMillis()));
    }

    @Override
    public boolean bind(Digest handle, Digest subject) {
        return database.transaction(sql -> sql.update("""
                update web_session set subject_digest=? where handle_digest=? and expires_at > clock_timestamp()
                  and (subject_digest is null or subject_digest=?)
                """, subject.value(), handle.value(), subject.value()) == 1);
    }

    @Override
    public boolean belongsTo(Digest handle, Digest subject) {
        return database.transaction(sql -> sql.first("""
                select 1 from web_session where handle_digest=? and subject_digest=? and expires_at > clock_timestamp()
                """, row -> true, handle.value(), subject.value()).isPresent());
    }

    @Override
    public Optional<String> lookup(Digest handle) {
        return database.transaction(sql -> sql.first("""
                select encrypted_state from web_session where handle_digest = ? and expires_at > clock_timestamp()
                """, row -> row.getString(1), handle.value()));
    }

    @Override
    public boolean renew(Digest handle, Digest subject) {
        return database.transaction(sql -> {
            // Check the time after acquiring the lock. A queued request must not revive an expired session.
            if (sql.first("select 1 from web_session where handle_digest = ? and subject_digest = ? for update",
                    row -> true, handle.value(), subject.value()).isEmpty()) return false;
            return sql.update("""
                    update web_session set expires_at = least(absolute_expiry,
                        statement_timestamp() + idle_ms * interval '1 millisecond')
                    where handle_digest = ? and expires_at > statement_timestamp()
                    """, handle.value()) == 1;
        });
    }

    @Override
    public void revoke(Digest handle) {
        database.transaction(sql -> sql.update("delete from web_session where handle_digest = ?", handle.value()));
    }

    @Override
    public int removeExpired() {
        return database.transaction(sql -> sql.update("delete from web_session where expires_at <= statement_timestamp()"));
    }
}
