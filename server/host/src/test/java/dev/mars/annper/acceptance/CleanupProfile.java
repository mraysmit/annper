package dev.mars.annper.acceptance;

import static org.junit.jupiter.api.Assertions.*;

import com.microsoft.playwright.Page;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import tools.jackson.databind.json.JsonMapper;

/** NFR-REL-002. A separate Failsafe profile so no unrelated tests share the measured host. */
class CleanupProfile {
    private record Snapshot(int operations, int handles, int platformConnections, int businessConnections,
                            long temporaryFiles, long databaseTempFiles) {}

    @Test
    @Timeout(600)
    void failedChangesReleaseResources(@org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        new HubJourneyIT().exercise(root, HubJourneyIT.Profile.CLEANUP);
    }

    static void measure(Path temp, PlatformDatabase platform, PlatformDatabase business, Program host, Page page)
            throws Exception {
        page.getByText("Harbour Mill").first().waitFor();
        String version = platform.query("select digest from definition_version where application='ops' and version=1");
        // Fail the SECOND update, after the first has executed. Sequences prove which trigger ran even after rollback.
        business.query("""
                alter role eu_editor set statement_timeout = '150ms';
                create sequence ops.cancelled;
                create sequence ops.timed_out;
                create sequence ops.refused;
                grant usage on sequence ops.cancelled, ops.timed_out, ops.refused to eu_editor;
                create function ops.interrupt_change() returns trigger language plpgsql as $$
                begin
                    if new.owner='cancel' then
                        perform nextval('ops.cancelled');
                        if not pg_cancel_backend(pg_backend_pid()) then raise exception 'Cancellation failed'; end if;
                        perform pg_sleep(0.01);
                    elsif new.owner='timeout' then
                        perform nextval('ops.timed_out');
                        perform pg_sleep(2);
                    else
                        perform nextval('ops.refused');
                        raise exception 'Private provider detail' using errcode='23514';
                    end if;
                    return new;
                end $$;
                create trigger interrupt_change before update on ops.orders for each row
                    when (old.id=52) execute function ops.interrupt_change()
                """);
        var snapshots = new ArrayList<Snapshot>();
        runBatch(page, version, 0, 12);
        snapshots.add(snapshot(0, temp, platform, business, host));
        for (int i = 0; i < 1000; i += 100) {
            runBatch(page, version, i, 100);
            var observed = snapshot(i + 100, temp, platform, business, host);
            snapshots.add(observed);
            System.out.println(observed);
        }
        assertEquals("338|337|337", business.query("""
                select c.last_value,t.last_value,r.last_value from ops.cancelled c, ops.timed_out t, ops.refused r
                """));
        assertEquals("675|337|1012", platform.query("""
                select count(*) filter(where outcome='FAILED'), count(*) filter(where outcome='REJECTED'),
                       count(distinct correlation_id) from operation where scope='orders'
                """));
        assertEquals("0", business.query("select count(*) from annper_evidence.receipt"));
        assertEquals("3|Receiving\n1|Dispatch", business.query(
                "select version,owner from ops.orders where id in (51,52) order by id").replace("\r\n","\n"));
        assertFalse(host.output().contains("Private provider detail"));
        var first = snapshots.getFirst();
        Files.writeString(Path.of("target/cleanup-profile.json"), JsonMapper.builder().build().writeValueAsString(
                Map.of("warmupOperations", 12, "cancellations", 334, "timeouts", 333, "rejections", 333,
                        "snapshots", snapshots)));
        for (var sample : snapshots) {
            assertEquals(first.platformConnections, sample.platformConnections, sample.toString());
            assertEquals(0, sample.businessConnections, sample.toString());
            assertEquals(first.temporaryFiles, sample.temporaryFiles, sample.toString());
            assertEquals(first.databaseTempFiles, sample.databaseTempFiles, sample.toString());
        }
        // Include all OS handles, even transient networking/event handles. Compare stable windows.
        int early = median(snapshots.subList(0, 3));
        int late = median(snapshots.subList(8, 11));
        assertTrue(late <= early + 4, "Host handles grew from " + early + " to " + late);
    }

    private static int median(List<Snapshot> window) {
        return window.stream().mapToInt(Snapshot::handles).sorted().toArray()[1];
    }

    private static void runBatch(Page page, String version, int offset, int count) {
        assertEquals(count, page.evaluate("""
                async ([definitionVersion, offset, count]) => {
                  for (let i = offset; i < offset + count; i++) {
                    const owner = ['cancel','timeout','reject'][i % 3]
                    const changes = [
                      {action:'UPDATE', id:'O51', version:'3', fields:{owner:'Must roll back'}},
                      {action:'UPDATE', id:'O52', version:'1', fields:{owner}}
                    ]
                    const response = await fetch('/api/v1/hub/orders/changes', {method:'POST', referrerPolicy:'origin',
                      headers:{'Content-Type':'application/json','X-Annper-CSRF':'change'},
                      body:JSON.stringify({definitionVersion, key:crypto.randomUUID(), changes})})
                    const reply = await response.json()
                    if (!response.ok || reply.outcome !== (owner === 'reject' ? 'REJECTED' : 'FAILED') ||
                        reply.rows.length !== 0) throw new Error('Unexpected result at ' + i + ' ' + response.status +
                          ' ' + reply.outcome + ' ' + response.headers.get('X-Correlation-ID'))
                  }
                  return count
                }
                """, List.of(version, offset, count)));
    }

    private static Snapshot snapshot(int count, Path temp, PlatformDatabase platform, PlatformDatabase business,
                                     Program host) throws Exception {
        var counters = """
                select (select count(*) from pg_stat_activity where datname=current_database()
                  and backend_type='client backend' and pid<>pg_backend_pid()),temp_files
                from pg_stat_database where datname=current_database()
                """;
        var p = platform.query(counters).split("[|]");
        var b = business.query(counters).split("[|]");
        try (var files = Files.walk(temp)) {
            return new Snapshot(count, handles(host.pid()), Integer.parseInt(p[0]), Integer.parseInt(b[0]),
                    files.filter(Files::isRegularFile).count(), Long.parseLong(p[1]) + Long.parseLong(b[1]));
        }
    }

    private static int handles(long pid) throws Exception {
        if (java.io.File.separatorChar == '\\') {
            var command = new ProcessBuilder("pwsh", "-NoProfile", "-Command", "(Get-Process -Id " + pid + ").HandleCount")
                    .redirectError(ProcessBuilder.Redirect.INHERIT).start();
            try {
                assertTrue(command.waitFor(15, TimeUnit.SECONDS));
                assertEquals(0, command.exitValue());
                return Integer.parseInt(command.inputReader().readLine().trim());
            } finally { if (command.isAlive()) command.destroyForcibly(); }
        }
        try (var fds = Files.list(Path.of("/proc", Long.toString(pid), "fd"))) {
            return Math.toIntExact(fds.count());
        }
    }
}
