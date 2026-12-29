package dev.mars.annper.adapter.store.postgres;

import dev.mars.annper.release.DefinitionVersion;
import dev.mars.annper.release.Publication;
import dev.mars.annper.release.PublicationState;
import dev.mars.annper.release.ReleaseEvent;
import dev.mars.annper.release.ReleaseStore;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.RequestContext;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import javax.sql.DataSource;

public final class PostgresReleases implements ReleaseStore {

    private final Database database;

    public PostgresReleases(DataSource source) {
        database = new Database(source);
    }

    @Override
    public DefinitionVersion add(ApplicationId application, String content, RequestContext by) {
        return database.transaction(sql -> add(sql, application, content, by));
    }

    static DefinitionVersion add(Sql sql, ApplicationId application, String content, RequestContext by) {
            int number = sql.first("""
                    insert into publication (application, latest_version) values (?, 1)
                    on conflict (application) do update set latest_version = publication.latest_version + 1
                    returning latest_version
                    """, row -> row.getInt(1), application.value()).orElseThrow();
            var version = sql.first("""
                    insert into definition_version (application, version, digest, content, created_by, correlation_id)
                    values (?, ?, ?, ?, ?, ?) returning *
                    """, PostgresReleases::version, application.value(), number, Digest.of(content).value(), content,
                    by.subject().value(), by.correlation().value()).orElseThrow();
            sql.update("insert into definition_state (application, version) values (?, ?)", application.value(), number);
            return version;
    }

    @Override
    public Optional<DefinitionVersion> version(ApplicationId application, int number) {
        return database.transaction(sql -> sql.first("select * from definition_version where application = ? and version = ?",
                PostgresReleases::version, application.value(), number));
    }

    @Override
    public Optional<Published> published(ApplicationId application) {
        return database.transaction(sql -> sql.first("""
                select p.revision, v.* from publication p
                join definition_state s using (application)
                join definition_version v using (application, version)
                where p.application = ? and s.state = 'PUBLISHED'
                """, row -> new Published(row.getLong("revision"), version(row)), application.value()));
    }

    @Override
    public Publication publication(ApplicationId application) {
        record State(long revision, int version, PublicationState state) {}
        // Every application in the table has at least one version.
        var states = database.transaction(sql -> sql.query("""
                select revision, version, state from publication join definition_state using (application)
                where application = ?
                """, row -> new State(row.getLong(1), row.getInt(2), PublicationState.valueOf(row.getString(3))),
                application.value()));
        var versions = new HashMap<Integer, PublicationState>();
        states.forEach(state -> versions.put(state.version(), state.state()));
        return new Publication(application, states.isEmpty() ? 0 : states.getFirst().revision(), versions);
    }

    @Override
    public boolean save(Publication changed, String reason, RequestContext by) {
        return database.transaction(sql -> save(sql, changed, reason, by));
    }

    static boolean save(Sql sql, Publication changed, String reason, RequestContext by) {
            var application = changed.application().value();
            int updated = sql.update("update publication set revision = revision + 1 where application = ? and revision = ?",
                    application, changed.revision());
            if (updated == 0) return false;

            // The published version comes last, because the database never allows two at once.
            changed.versions().entrySet().stream()
                    .sorted(Comparator.comparing(version -> version.getValue() == PublicationState.PUBLISHED))
                    .forEach(version -> saveState(sql, changed, version, reason, by));
            return true;
    }

    @Override
    public List<ReleaseEvent> history(ApplicationId application, int limit) {
        return database.transaction(sql -> sql.query("""
                select * from release_event where application = ? order by revision desc, version desc limit ?
                """, row -> new ReleaseEvent(row.getLong("revision"), row.getInt("version"),
                PublicationState.valueOf(row.getString("state")), row.getString("reason"),
                Sql.context(row, "changed_by"), Sql.instant(row, "changed_at")), application.value(), limit));
    }

    private static void saveState(Sql sql, Publication changed, Map.Entry<Integer, PublicationState> version, String reason,
            RequestContext by) {
        var application = changed.application().value();
        var state = version.getValue().name();
        int updated = sql.update("update definition_state set state = ? where application = ? and version = ? and state <> ?",
                state, application, version.getKey(), state);
        if (updated == 0) return;
        sql.update("""
                insert into release_event (application, revision, version, state, reason, changed_by, correlation_id)
                values (?, ?, ?, ?, ?, ?, ?)
                """, application, changed.revision() + 1, version.getKey(), state, reason, by.subject().value(),
                by.correlation().value());
    }

    private static DefinitionVersion version(ResultSet row) throws SQLException {
        return new DefinitionVersion(new ApplicationId(row.getString("application")), row.getInt("version"),
                new Digest(row.getString("digest")), row.getString("content"), Sql.context(row, "created_by"),
                Sql.instant(row, "created_at"));
    }
}
