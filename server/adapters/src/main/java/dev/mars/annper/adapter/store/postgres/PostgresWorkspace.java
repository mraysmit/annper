package dev.mars.annper.adapter.store.postgres;

import dev.mars.annper.preferences.WorkspaceStore;
import java.util.ConcurrentModificationException;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import javax.sql.DataSource;

public final class PostgresWorkspace implements WorkspaceStore {
    private final Database database;

    public PostgresWorkspace(DataSource source) { database = new Database(source); }

    private <T> T current(Scope scope, Function<Sql, T> work) {
        return database.transaction(sql -> {
            if (sql.admission(scope.application(), scope.version()).orElse(-1) != scope.publication()) {
                throw new ConcurrentModificationException();
            }
            return work.apply(sql);
        });
    }

    @Override
    public Saved filters(Scope scope) {
        return current(scope, sql -> sql.first("""
                select revision, content, digest from daily_order_filter where subject=? and application=?
                """, row -> {
            String content = row.getString("content");
            boolean stale = content != null && !scope.digest().value().equals(row.getString("digest"));
            return new Saved(row.getLong("revision"), stale ? null : content, stale);
        }, scope.subject().value(), scope.application().value()).orElse(new Saved(0, null, false)));
    }

    @Override
    public Saved replace(Scope scope, long revision, String content) {
        return current(scope, sql -> {
            var subject = scope.subject().value();
            var app = scope.application().value();
            var digest = scope.digest().value();
            int changed = revision == 0 ? sql.update("""
                    insert into daily_order_filter(subject, application, revision, digest, content)
                    values (?,?,1,?,?) on conflict do nothing
                    """, subject, app, digest, content) : sql.update("""
                    update daily_order_filter set revision=revision+1, digest=?, content=?
                    where subject=? and application=? and revision=?
                    """, digest, content, subject, app, revision);
            if (changed != 1) throw new ConcurrentModificationException();
            return new Saved(revision + 1, content, false);
        });
    }

    private static final String ELIGIBLE = """
            from workspace_notice n where n.application=? and (n.recipient is null or n.recipient=?)
                and n.starts_at <= statement_timestamp() and n.expires_at > statement_timestamp()
            """;

    @Override
    public List<Notice> inbox(Scope scope) {
        var subject = scope.subject().value();
        return current(scope, sql -> sql.query("select n.* " + ELIGIBLE + """
                and not exists(select from notice_ack a where a.notice=n.id and a.subject=?)
                order by priority desc, starts_at, id limit 50
                """, row -> new Notice(row.getObject("id", UUID.class), row.getString("body"),
                        row.getString("kind"), row.getInt("priority")), scope.application().value(), subject, subject));
    }

    @Override
    public boolean acknowledge(Scope scope, UUID message) {
        var subject = scope.subject().value();
        return current(scope, sql -> {
            if (sql.first("select n.id " + ELIGIBLE + " and n.id=? for share", row -> true,
                    scope.application().value(), subject, message).isEmpty()) return false;
            sql.update("insert into notice_ack(notice,subject) values (?,?) on conflict do nothing", message, subject);
            return true;
        });
    }
}
