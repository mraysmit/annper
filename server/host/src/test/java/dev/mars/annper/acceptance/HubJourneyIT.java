package dev.mars.annper.acceptance;

import static org.junit.jupiter.api.Assertions.*;

import com.microsoft.playwright.Browser;
import com.microsoft.playwright.BrowserContext;
import com.microsoft.playwright.BrowserType;
import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.Playwright;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import com.microsoft.playwright.options.AriaRole;
import com.microsoft.playwright.options.ForcedColors;
import com.microsoft.playwright.options.SelectOption;
import com.microsoft.playwright.options.WaitForSelectorState;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.io.TempDir;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.images.builder.Transferable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

class HubJourneyIT {
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String STUDIO = "/api/v1/studio";
    private static final String HUB = "/api/v1/hub/";
    private static final String SESSION = "/api/v1/session";
    private final Map<String, String> subjects = new HashMap<>();
    private final String password = UUID.randomUUID().toString();
    private String origin;
    private String issuer;
    private Browser browser;

    @Test
    @Timeout(480)
    void authorReviewPublishAndOperate(@TempDir Path root) throws Exception {
        exercise(root, Profile.JOURNEY);
    }

    @Test
    @Timeout(480)
    void inventoryByProduct(@TempDir Path root) throws Exception {
        exercise(root, Profile.INVENTORY);
    }

    @Test
    @Timeout(480)
    void regionalScreensAndCustomerProducts(@TempDir Path root) throws Exception {
        exercise(root, Profile.EXTENDED);
    }

    enum Profile { JOURNEY, INVENTORY, EXTENDED, CHANGES, READS, CLEANUP }

    void exercise(Path root, Profile profileRun) throws Exception {
        String secret = UUID.randomUUID().toString();
        String tlsPassword = UUID.randomUUID().toString();
        var key = root.resolve("host.p12");
        String pin = KeycloakIT.certificate(key, tlsPassword);
        int https = KeycloakIT.port();
        int oidc = KeycloakIT.port();
        origin = "https://127.0.0.1:" + https;
        issuer = "http://127.0.0.1:" + oidc + "/realms/hub";
        var realm = JSON.createObjectNode().put("realm","hub").put("enabled",true).put("sslRequired","none");
        var client = realm.putArray("clients").addObject().put("clientId","annper").put("secret",secret)
                .put("publicClient",false).put("enabled",true);
        client.putArray("redirectUris").add(origin + "/auth/login");
        client.putObject("attributes").put("pkce.code.challenge.method","S256")
                .put("post.logout.redirect.uris", origin + "/workspace/");
        client.putArray("protocolMappers").addObject().put("name","region").put("protocol","openid-connect")
                .put("protocolMapper","oidc-usermodel-attribute-mapper").putObject("config")
                .put("user.attribute","region").put("claim.name","region").put("jsonType.label","String")
                .put("id.token.claim","true").put("access.token.claim","true");
        var users = realm.putArray("users");
        var identities = new java.util.ArrayList<>(List.of("first","second","maker","security","layout","connection","policy","east","visitor"));
        List<String> editors = switch (profileRun) {
            case JOURNEY, INVENTORY -> List.of();
            case EXTENDED -> List.of("adder","remover","salesonly","ordersonly");
            case CHANGES -> InteractiveChangeProfile.editors();
            case READS -> List.of("readerprofile");
            case CLEANUP -> List.of("soak");
        };
        identities.addAll(editors);
        identities.add("support");
        for (String name : identities) {
            subjects.put(name, UUID.randomUUID().toString());
            var user = users.addObject().put("id",subjects.get(name)).put("username",name).put("enabled",true)
                    .put("email",name+"@example.test").put("emailVerified",true).put("firstName","Test").put("lastName",name);
            user.putObject("attributes").putArray("region").add(name.equals("visitor") ? "UK" : "EU");
            user.putArray("credentials").addObject().put("type","password").put("value",password).put("temporary",false);
        }
        try (var provider = new GenericContainer<>(KeycloakIT.IMAGE)
                .withCopyToContainer(Transferable.of(realm.toString()), "/opt/keycloak/data/import/hub-realm.json")
                .withCommand("start-dev","--import-realm").withExposedPorts(8080)
                .waitingFor(Wait.forHttp("/realms/hub/.well-known/openid-configuration")
                        .withStartupTimeout(Duration.ofSeconds(180)));
                var platform = new PlatformDatabase(); var business = new PlatformDatabase()) {
            provider.setPortBindings(List.of("127.0.0.1:" + oidc + ":8080"));
            provider.start();
            var env = new HashMap<>(platform.settings());
            env.put("ANNPER_ADMINISTRATORS",subjects.get("first")+","+subjects.get("second"));
            env.put("ANNPER_BUSINESS_URL",business.settings().get("ANNPER_STORE_URL"));
            for (var entry : Map.of("EDITOR","eu_editor","UK","uk_reader","EU","eu_reader").entrySet()) {
                String value = UUID.randomUUID().toString();
                env.put("ANNPER_BUSINESS_"+entry.getKey(),value);
                business.query("create role " + entry.getValue() + " login password '" + value + "'");
            }
            var workerEnv = new HashMap<>(platform.settings());
            String receiptPassword = UUID.randomUUID().toString();
            business.query("create role ops_worker login password '" + receiptPassword + "'");
            workerEnv.put("ANNPER_BUSINESS_RECEIPT",receiptPassword);
            workerEnv.put("ANNPER_BUSINESS_URL",env.get("ANNPER_BUSINESS_URL"));
            workerEnv.put("ANNPER_ADMINISTRATORS",env.get("ANNPER_ADMINISTRATORS"));
            business.query(Files.readString(Path.of("../adapters/src/main/resources/db/business/V1__provider_receipts.sql")));
            business.query(Files.readString(Path.of("../adapters/src/test/resources/provider/operations_hub.sql")));
            boolean extended = profileRun == Profile.EXTENDED;
            if (profileRun == Profile.INVENTORY || extended) {
                env.put(extended ? "ANNPER_EXTENDED" : "ANNPER_INVENTORY","true");
                workerEnv.put(extended ? "ANNPER_EXTENDED" : "ANNPER_INVENTORY","true");
                business.query(Files.readString(Path.of("../adapters/src/test/resources/provider/inventory.sql")));
                if (extended) business.query(Files.readString(Path.of("../adapters/src/test/resources/provider/extended.sql")));
            }
            env.put("QUARKUS_OIDC_TENANT_ENABLED","true");
            env.put("QUARKUS_OIDC_AUTH_SERVER_URL",issuer);
            env.put("QUARKUS_OIDC_CLIENT_ID","annper");
            env.put("QUARKUS_OIDC_CREDENTIALS_SECRET",secret);
            env.put("QUARKUS_OIDC_TOKEN_STATE_MANAGER_ENCRYPTION_SECRET",UUID.randomUUID().toString());
            env.put("ANNPER_SESSION_ORIGIN",origin);
            env.put("ANNPER_SESSION_IDLE","PT10M");
            env.put("ANNPER_SESSION_ABSOLUTE","PT30M");
            env.put("QUARKUS_HTTP_SSL_PORT",Integer.toString(https));
            env.put("QUARKUS_HTTP_SSL_CERTIFICATE_KEY_STORE_FILE",key.toString());
            env.put("QUARKUS_HTTP_SSL_CERTIFICATE_KEY_STORE_PASSWORD",tlsPassword);
            try (var playwright = Playwright.create()) {
                var options = new BrowserType.LaunchOptions().setHeadless(true)
                        .setArgs(List.of("--ignore-certificate-errors-spki-list="+pin));
                String chrome = System.getenv("ANNPER_BROWSER");
                if (chrome == null) options.setChannel("chrome");
                else options.setExecutablePath(Path.of(chrome));
                String lost;
                var temporary = Files.createDirectory(root.resolve("host-temp"));
                try (var host = new Program("host",root,env,"-Djava.io.tmpdir=" + temporary, "-Dannper.studio.preview=true");
                     var testBrowser = playwright.chromium().launch(options)) {
                    host.awaitLog("Listening on");
                    browser = testBrowser;
                    journey(platform, business, editors, profileRun == Profile.INVENTORY || extended);
                    if (profileRun == Profile.INVENTORY || extended) {
                        if (extended) checkRegionalScreens(business);
                        else checkInventory(platform,business);
                        try (var worker = new Program("worker",root,workerEnv)) {
                            worker.awaitLog("Receipt verified and refresh delivered");
                            long deadline = System.nanoTime() + Duration.ofSeconds(30).toNanos();
                            while (!platform.query("select count(*) from hub_change_event").equals(extended ? "1" : "3")) {
                                if (System.nanoTime() > deadline) fail("Undelivered refresh");
                                Thread.sleep(200);
                            }
                            assertEquals(extended ? "associations|1" : "inventory|3",
                                    platform.query("select dataset,generation from hub_generation"));
                        }
                        return;
                    }
                    if (profileRun == Profile.CLEANUP) {
                        CleanupProfile.measure(temporary, platform, business, host, login("soak"));
                        return;
                    }
                    if (profileRun == Profile.CHANGES) {
                        InteractiveChangeProfile.measure(origin, key, tlsPassword, platform, business, host, this::login);
                        return;
                    }
                    if (profileRun == Profile.READS) {
                        InteractiveReadProfile.measure(origin, key, tlsPassword, platform, business, login("readerprofile"));
                        return;
                    }
                    assertTrue(host.output().contains("Support lookup failed before audit commit"));
                    assertFalse(host.output().contains("Private audit failure"));
                    lost = interruptSave(platform, business);
                    schedule();
                }
                runWithoutHost(root, workerEnv, platform, business);
                try (var restarted = new Program("host",root,env); var fresh = playwright.chromium().launch(options)) {
                    restarted.awaitLog("Listening on");
                    browser = fresh;
                    recover(platform, business, lost, (editor, maker) -> {
                        for (String size : List.of("1366,768", "1920,1080")) {
                            var profile = new BrowserType.LaunchPersistentContextOptions().setHeadless(true)
                                    .setViewportSize(null).setLocale("en-US")
                                    .setArgs(List.of("--window-size=" + size, "--force-device-scale-factor=1",
                                            "--ignore-certificate-errors-spki-list="+pin));
                            if (chrome == null) profile.setChannel("chrome");
                            else profile.setExecutablePath(Path.of(chrome));
                            String display = size.replace(',', 'x');
                            try (var zoom = playwright.chromium().launchPersistentContext(root.resolve(display), profile)) {
                                checkAccessibility(zoom, editor, maker, display);
                            }
                        }
                    });
                }
                checkExhaustedDelivery(root, workerEnv, platform, business);
            }
        }
    }

    private static void checkExhaustedDelivery(Path root, Map<String,String> env, PlatformDatabase platform,
                                                PlatformDatabase business) throws Exception {
        // Accelerate only the final attempt of a real customer save made after the worker stopped.
        var operation = UUID.fromString(platform.query("""
                select o.id from operation o left join hub_change_event e on o.id=e.operation_id
                where o.scope='customers' and o.outcome='COMMITTED' and e.operation_id is null
                order by o.accepted_at desc limit 1
                """));
        platform.query("""
                update operation set check_attempts=7, check_after=now() where id='%s';
                create function block_refresh() returns trigger language plpgsql as $$
                begin raise exception 'Private refresh failure'; end $$;
                create trigger block_refresh before insert on hub_change_event for each row
                    when (new.operation_id='%s') execute function block_refresh()
                """.formatted(operation,operation));
        try (var worker = new Program("worker",root,env)) {
            var alert = worker.awaitLog("REFRESH_ATTENTION");
            assertEquals(operation.toString(), alert.path("operationId").asString());
            assertEquals(platform.query("select correlation_id from operation where id='"+operation+"'"),
                    alert.path("correlationId").asString());
            assertFalse(worker.output().contains("Private refresh failure"));
        }
        assertEquals("COMMITTED|8|0",platform.query("""
                select outcome,check_attempts,(select count(*) from hub_change_event where operation_id=o.id)
                from operation o where o.id='%s'
                """.formatted(operation)));
        assertEquals("11",business.query("select count(*) from annper_evidence.receipt"));
    }

    private void schedule() {
        var maker = login("maker");
        var state = call(maker,STUDIO,null,200);
        call(maker,STUDIO,Map.of(),422);
        call(maker,STUDIO,Map.of("action","create"),422);
        for (String reason : List.of(" ","a".repeat(501))) {
            call(maker,STUDIO,command("create",state).put("reason",reason),422);
        }
        call(maker,STUDIO,command("terminate",state),422);
        call(maker,STUDIO,command("propose",state),422);
        call(maker,STUDIO,command("propose",state).put("role","CONFIGURATOR"),422);
        call(maker,STUDIO,command("create",state).put("generation","5"),409);
        call(maker,STUDIO,command("create",state).put("digest","stale"),409);
        call(maker,STUDIO,command("rollback",state),409);
        state = call(maker,STUDIO,command("create",state),200);
        call(maker,STUDIO,command("save",state),422);
        call(maker,STUDIO,command("save",state).put("digest","stale"),409);
        call(maker,STUDIO,command("invalid",state),422);
        call(maker,STUDIO,command("review",state),403);
        call(maker,STUDIO,command("cancelSchedule",state),409);
        var definition = JSON.readTree(state.at("/draft/content").asString());
        ((ObjectNode) definition.at("/layout/screens/0")).put("title","Scheduled orders");
        state = call(maker,STUDIO,command("save",state).put("document",definition.toString()),200);
        var reviewer = login("layout");
        call(reviewer,STUDIO,command("save",state).put("document",definition.toString()),403);
        call(reviewer,STUDIO,command("cancelSchedule",state),403);
        call(reviewer,STUDIO,command("review",state).put("area","CONNECTION"),403);
        call(maker,STUDIO,command("schedule",state),422);
        String later = java.time.Instant.now().plusSeconds(300).toString();
        call(maker,STUDIO,command("schedule",state).put("scheduledAt",later),403);
        call(reviewer,STUDIO,command("review",state).put("area","LAYOUT"),200);
        var unchanged = call(maker,STUDIO,command("save",state).put("document",definition.toString()),200);
        assertEquals(1,unchanged.at("/draft/reviews").size());
        assertEquals(1,call(maker,STUDIO,command("validate",state),200).at("/draft/reviews").size());
        call(reviewer,STUDIO,command("schedule",state).put("scheduledAt",later),403);
        call(maker,STUDIO,command("schedule",state).put("scheduledAt","invalid"),422);
        call(maker,STUDIO,command("schedule",state).put("scheduledAt","2020-01-01T00:00:00Z"),409);
        state = call(maker,STUDIO,command("schedule",state).put("scheduledAt",later),200);
        call(maker,STUDIO,command("publish",state),409);
        call(maker,STUDIO,command("cancelSchedule",state).put("scheduledAt","old"),409);
        call(maker,STUDIO,command("cancelSchedule",state).put("scheduledAt",state.path("scheduledAt").asString()),200);
        maker.navigate(origin+"/studio/");
        click(maker,"Schedule");
        maker.getByLabel("Publish at (UTC)").fill(java.time.Instant.now().plusSeconds(6).toString().substring(0,19));
        maker.getByLabel("Reason").fill("Scheduled caption change");
        click(maker,"Confirm");
        maker.getByText("Schedule publication completed.").waitFor();
    }

    private void runWithoutHost(Path root, Map<String,String> env, PlatformDatabase platform,
                                PlatformDatabase business) throws Exception {
        // Force delivery to fail once. The business commit must survive and a new worker must retry it.
        platform.query("""
                create function stop_delivery() returns trigger language plpgsql as $$
                begin raise exception 'Delivery stopped'; end $$;
                create trigger stop_delivery before insert on hub_change_event for each row execute function stop_delivery()
                """);
        try (var worker = new Program("worker",root,env)) {
            var failure = worker.awaitLog("Receipt or delivery failed");
            var operation = UUID.fromString(failure.path("operationId").asString());
            assertEquals(platform.query("select correlation_id from operation where id='" + operation + "'"),
                    failure.path("correlationId").asString());
            assertFalse(worker.output().contains("Delivery stopped"));
            assertEquals("0",platform.query("select count(*) from hub_change_event"));
            long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
            while (!platform.query("select count(*) from operation where outcome='COMMITTED'").equals("9")) {
                if (System.nanoTime()>deadline) fail("Recovery must settle even if delivery fails");
                Thread.sleep(200);
            }
            var missing = UUID.randomUUID();
            var reference = UUID.randomUUID();
            platform.query("""
                    insert into operation(id,subject,application,version,publication_revision,scope,key,input_digest,
                                          expected_rows,correlation_id,check_attempts,outcome,settled_at)
                    values ('%s','unresolved-fixture','ops',1,1,'orders',gen_random_uuid(),repeat('a',64),
                            1,'%s',7,'UNKNOWN',now())
                    """.formatted(missing,reference));
            var attention = worker.awaitLog("RECEIPT_ATTENTION");
            assertEquals(missing.toString(), attention.path("operationId").asString());
            assertEquals(reference.toString(), attention.path("correlationId").asString());
            assertFalse(worker.output().contains("unresolved-fixture"));
        }
        platform.query("drop trigger stop_delivery on hub_change_event; drop function stop_delivery()");
        try (var first = new Program("worker",root,env); var second = new Program("worker",root,env)) {
            first.awaitLog("annper-worker 0.1.0-SNAPSHOT on JVM");
            second.awaitLog("annper-worker 0.1.0-SNAPSHOT on JVM");
            long deadline = System.nanoTime() + Duration.ofSeconds(45).toNanos();
            while (!platform.query("select count(*) from hub_change_event").equals("9")
                    || !platform.query("select count(*) from studio_schedule").equals("0")) {
                if (System.nanoTime() > deadline) fail("Worker did not complete recovery and publication");
                Thread.sleep(250);
            }
            assertEquals("9",platform.query("select generation from hub_generation where dataset='orders'"));
            assertEquals("6",platform.query("select generation from hub_generation where dataset='customers'"));
            assertEquals("1",platform.query("select count(*) from studio_event where action='scheduledPublication'"));
            assertEquals("UNKNOWN|8|false", platform.query("""
                    select outcome,check_attempts,(e.operation_id is not null)::text
                    from operation o left join hub_change_event e on e.operation_id=o.id
                    where subject='unresolved-fixture'
                    """));
            assertEquals("9",business.query("select count(*) from annper_evidence.receipt"));
        }
    }

    private String interruptSave(PlatformDatabase platform, PlatformDatabase business) throws Exception {
        Page editor = login("east");
        click(editor, "Customer records");
        editor.getByLabel("Phone").waitFor();
        var attempts = new java.util.concurrent.atomic.AtomicInteger();
        // Pause Chrome at the response stage so the server really commits before the transport fails.
        var transport = editor.context().newCDPSession(editor);
        var options = new com.google.gson.JsonObject();
        var pattern = new com.google.gson.JsonObject();
        pattern.addProperty("urlPattern", origin + HUB + "customers/changes");
        pattern.addProperty("requestStage", "Response");
        var patterns = new com.google.gson.JsonArray();
        patterns.add(pattern);
        options.add("patterns", patterns);
        transport.on("Fetch.requestPaused", event -> {
            attempts.incrementAndGet();
            assertEquals(200, event.get("responseStatusCode").getAsInt());
            var failure = new com.google.gson.JsonObject();
            failure.add("requestId", event.get("requestId"));
            failure.addProperty("errorReason", "ConnectionClosed");
            transport.send("Fetch.failRequest", failure);
        });
        transport.send("Fetch.enable", options);
        changePhoneWithoutReply(editor, "0303");
        click(editor, "Check status");
        editor.getByText("Change confirmed.", new Page.GetByTextOptions().setExact(false)).waitFor();
        assertEquals(1, attempts.get(), "Checking status must never re-POST");
        assertEquals("8", business.query("select count(*) from annper_evidence.receipt"));

        // Lose the platform acknowledgement as well. Only the independent business receipt survives.
        platform.query("""
                create function skip_settle() returns trigger language plpgsql as $$
                begin return null; end $$;
                create trigger skip_settle before update on operation for each row execute function skip_settle()
                """);
        changePhoneWithoutReply(editor, "0404");
        assertEquals(2, attempts.get());
        transport.detach();
        platform.query("drop trigger skip_settle on operation; drop function skip_settle()");
        String id = platform.query("select id from operation where outcome = 'IN_PROGRESS'");
        UUID.fromString(id);
        String digest = call(editor,SESSION,null,200).at("/applications/0/definitionVersion").asString();
        String current = business.query("select version from ops.customer where id=41");
        call(editor,HUB+"customers/changes",batch(digest,"UPDATE","C41",current,Map.of("phone","0505")),409);
        assertEquals("9", business.query("select count(*) from annper_evidence.receipt"));
        return id;
    }

    private void changePhoneWithoutReply(Page editor, String phone) {
        click(editor, "Edit");
        editor.locator("dialog").getByLabel("Phone").fill(phone);
        click(editor, "Save");
        editor.locator("dialog").getByText("Unable to confirm the outcome.", new com.microsoft.playwright.Locator.GetByTextOptions()
                .setExact(false)).waitFor();
    }

    private void recover(PlatformDatabase platform, PlatformDatabase business, String id,
                         java.util.function.BiConsumer<Page, Page> checkDisplays) throws Exception {
        Page visitor = login("visitor");
        String path = HUB + "operations?id=" + id;
        assertEquals(0, call(visitor,path,null,200).size());
        assertEquals(0, call(visitor,HUB+"operations",null,200).size());
        assertEquals("0", platform.query("select count(*) from operation where outcome='IN_PROGRESS'"));
        Page editor = login("east");
        editor.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Scheduled orders")).waitFor();
        click(editor, "Recent operations");
        var row = editor.locator("dialog tbody tr").filter(new com.microsoft.playwright.Locator.FilterOptions().setHasText(id));
        row.getByText("Committed").waitFor();
        capture(editor, "recovery");
        var status = call(editor,path,null,200).get(0);
        assertEquals(5, status.size());
        assertEquals("DELIVERED",status.path("delivery").asString());
        assertEquals("customers", status.path("dataset").asString());
        assertEquals(id, status.path("operation").asString());
        assertEquals("COMMITTED", status.path("outcome").asString());
        assertEquals("0", platform.query("select count(*) from operation where outcome='IN_PROGRESS'"));
        assertEquals("9", business.query("select count(*) from annper_evidence.receipt"));
        assertEquals("0404", business.query("select phone from ops.customer where id=41"));
        editor.keyboard().press("Escape");
        Page second = login("east");
        for (Page page : List.of(editor,second)) {
            click(page, "Customer records");
            click(page, "Edit");
        }
        editor.locator("dialog").getByLabel("Phone").fill("0606");
        second.locator("dialog").getByLabel("Notes").fill("Keep this change");
        click(editor, "Save");
        editor.getByText("Saved C41").waitFor();
        click(second, "Save");
        second.getByText("This record has changed").waitFor();
        click(second, "Use mine");
        assertEquals("0606", second.locator("dialog").getByLabel("Phone").inputValue());
        click(second, "Save");
        second.getByText("Saved C41").waitFor();
        assertEquals("0606|Keep this change", business.query("select phone,notes from ops.customer where id=41"));
        assertEquals("11", business.query("select count(*) from annper_evidence.receipt"));

        var maker = login("maker");
        click(second,"Edit");
        second.locator("dialog").getByLabel("Notes").fill("Still editing");
        call(maker,STUDIO,command("rollback",call(maker,STUDIO,null,200)).put("version",1),200);
        second.evaluate("() => window.dispatchEvent(new Event('focus'))");
        second.locator("button.tab").filter(new Locator.FilterOptions().setHasText("Order register EU")).waitFor();
        second.locator("dialog").getByLabel("Notes").waitFor();
        assertEquals("Still editing",second.locator("dialog").getByLabel("Notes").inputValue());
        assertEquals("0606|Keep this change",business.query("select phone,notes from ops.customer where id=41"));
        second.close();
        assertFalse(call(maker,STUDIO,null,200).path("canPreview").asBoolean());
        call(maker, STUDIO + "/preview", Map.of(), 403);
        editor.reload();
        editor.getByRole(AriaRole.BUTTON,new Page.GetByRoleOptions().setName("Order register EU")).waitFor();
        String version = call(editor,SESSION,null,200).at("/applications/0/definitionVersion").asString();
        checkDisplays.accept(editor, maker);
        checkPaging(editor, business, version);
        checkMissingReceipt(editor, platform, business);
        var rollback = checkPermissionApproval(maker);
        String stale = HUB+"layout?definitionVersion="+version;
        call(editor,stale,null,409);
        var active = call(editor,SESSION,null,200).at("/applications/0");
        assertFalse(active.path("screens").valueStream().filter(s -> s.path("id").asString().equals("orders"))
                .findFirst().orElseThrow().path("options").toString().contains("Save"));
        String activeDigest = active.path("definitionVersion").asString();
        call(editor,HUB+"orders/changes",batch(activeDigest,"UPDATE","O51","3",Map.of("owner","Denied")),403);
        String layout = HUB+"layout?definitionVersion="+activeDigest;
        var tag = conditional(editor,layout,"",200).tag();
        var approved = reviewDraft(rollback);
        var queued = call(maker,STUDIO,command("schedule",approved).put("scheduledAt",
                java.time.Instant.now().plusSeconds(600).toString()),200);
        int number = queued.path("versions").valueStream().filter(v -> v.path("state").asString().equals("PUBLISHED"))
                .findFirst().orElseThrow().path("number").asInt();
        var withdraw = command("withdraw",queued).put("version",number);
        call(maker,STUDIO,withdraw,409);
        withdraw.put("scheduledAt",queued.path("scheduledAt").asString());
        call(maker,STUDIO,withdraw.deepCopy().put("version",number+1),409);
        call(visitor,STUDIO,withdraw,403);
        maker.navigate(origin+"/studio/");
        click(maker,"Versions");
        approveDialog(maker,"Withdraw");
        call(maker,STUDIO,withdraw,409);
        var withdrawn = call(maker,STUDIO,null,200);
        assertTrue(withdrawn.path("published").isNull());
        assertTrue(withdrawn.path("scheduledAt").isNull());
        assertEquals(queued.at("/draft/content"),withdrawn.at("/draft/content"));
        assertNotEquals(queued.at("/draft/generation"),withdrawn.at("/draft/generation"));
        assertEquals(0,withdrawn.at("/draft/reviews").size());
        assertEquals(3,withdrawn.at("/draft/areas").size());
        call(maker,STUDIO,command("publish",withdrawn),403);
        conditional(editor,layout,tag,403);
        call(editor,SESSION,null,403);
        call(editor,HUB+"customers/rows?definitionVersion="+version,null,403);
        editor.reload();
        click(editor,"Recent operations");
        editor.locator("dialog").getByText(id).waitFor();
        assertEquals(status,call(editor,path,null,200).get(0));
        call(editor,HUB+"operations?subject=visitor",null,422);
        var anonymous = browser.newPage();
        anonymous.navigate(origin + "/workspace/");
        call(anonymous,path,null,401);
        var restored = reviewDraft(withdrawn);
        call(maker, STUDIO, command("publish",restored),200);
        assertEquals(version,call(editor,SESSION,null,200).at("/applications/0/definitionVersion").asString());
        assertEquals("0606|Keep this change", business.query("select phone,notes from ops.customer where id=41"));
        assertEquals(status,call(editor,path,null,200).get(0));
        // Republishing must not regrant the support role revoked earlier in this journey.
        var support = login("support");
        call(support,STUDIO,null,403);
        support.close();
        assertEquals("1",platform.query("""
                select count(*) from studio_event where action='withdraw' and actor='%s'
                    and reason='Browser rehearsal' and detail='ops version %d %s'
                """.formatted(subjects.get("maker"),number,activeDigest)));
    }

    private JsonNode reviewDraft(JsonNode state) {
        for (var area : state.at("/draft/areas")) {
            var role = area.asString();
            var reviewer = login(role.equals("SECURITY") ? "policy" : role.toLowerCase(java.util.Locale.ROOT));
            state = call(reviewer,STUDIO,command("review",state).put("area",role),200);
            reviewer.close();
        }
        return state;
    }

    private void checkAccessibility(BrowserContext profile, Page editor, Page maker, String display) {
        for (int scale : List.of(100, 125, 150, 200)) {
            if (scale != 100) {
                var settings = profile.newPage();
                settings.navigate("chrome://settings/appearance");
                settings.locator("#zoomLevel").selectOption(new SelectOption().setLabel(scale + "%"));
                settings.close();
            }
            for (var source : List.of(editor, maker)) {
                profile.clearCookies();
                profile.addCookies(source.context().cookies(origin));
                var page = profile.newPage();
                boolean workspace = source == editor;
                page.navigate(origin + (workspace ? "/workspace/" : "/studio/"));
                page.waitForFunction("scale => Math.abs(devicePixelRatio * 100 - scale) < 0.01", scale);
                if (workspace) {
                    page.getByText("Harbour Mill").first().waitFor();
                    // The startup status check can finish after the rows arrive. Scan the enabled editor controls.
                    com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat(page.getByRole(AriaRole.BUTTON,
                            new Page.GetByRoleOptions().setName("Delete").setExact(true))).isEnabled();
                } else page.getByLabel("Orders title").waitFor();
                capture(page, (workspace ? "orders-" : "studio-") + display + "-" + scale);
                ShellChecks.scan(page);
                if (scale == 200) {
                    page.emulateMedia(new Page.EmulateMediaOptions().setForcedColors(ForcedColors.ACTIVE));
                    assertEquals(true, page.evaluate("() => matchMedia('(forced-colors: active)').matches"));
                    capture(page, (workspace ? "orders-" : "studio-") + display + "-contrast");
                }
                if (workspace) {
                    keyboardGrid(page);
                    click(page, "Customer records");
                    page.getByLabel("Credit limit").waitFor();
                    page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Delete").setExact(true)).hover();
                    ShellChecks.scan(page);
                    click(page, "Edit");
                    page.locator("dialog").getByLabel("Phone").waitFor();
                    ShellChecks.scan(page);
                    page.keyboard().press("Escape");
                    page.locator("dialog").waitFor(new com.microsoft.playwright.Locator.WaitForOptions()
                            .setState(com.microsoft.playwright.options.WaitForSelectorState.HIDDEN));
                }
                page.close();
            }
        }
    }

    private static void keyboardGrid(Page page) {
        var skip = page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Skip to rows"));
        skip.press("Enter");
        var first = page.locator("tbody th button").first();
        assertEquals(true, first.evaluate("el => document.activeElement === el"));
        assertEquals(true, page.locator(".ordersGrid").evaluate("""
                grid => {
                  const key = grid.querySelector('tbody th')
                  const x = key.getBoundingClientRect().left
                  grid.scrollLeft = grid.scrollWidth
                  const visible = Math.abs(x - key.getBoundingClientRect().left) < 1
                  grid.scrollLeft = 0
                  return visible
                }
                """));
        click(page, "Sort by Amount");
        assertEquals("ascending", page.locator("th[aria-sort=ascending]").getAttribute("aria-sort"));
        click(page, "New");
        var customer = page.locator("dialog").getByLabel("Customer");
        customer.press("Enter");
        var picker = page.getByRole(AriaRole.DIALOG, new Page.GetByRoleOptions().setName("Look up customer"));
        picker.getByRole(AriaRole.SEARCHBOX).fill("Harbour");
        picker.getByText("Harbour Mill").waitFor();
        ShellChecks.scan(page);
        page.keyboard().press("Escape");
        picker.waitFor(new Locator.WaitForOptions().setState(WaitForSelectorState.HIDDEN));
        page.waitForFunction("el => el === document.activeElement", customer.elementHandle());
        page.keyboard().press("Escape");
        click(page,"Discard");
    }

    private static void checkPaging(Page editor, PlatformDatabase business, String version) throws Exception {
        business.query("""
                insert into ops.orders (partition_id,version,updated_by,updated_at,customer,product,order_date,amount,owner)
                select 'EU',1,'seed',now(),41,1,current_date,10,'PagingCheck' from generate_series(1,101)
                """);
        String path = HUB+"orders/rows?definitionVersion="+version+"&search=PagingCheck";
        var first = call(editor,path,null,200);
        assertEquals(50,first.path("rows").size());
        var cursor = first.path("next").asString();
        assertEquals(first.at("/rows/49/id").asString(),cursor);
        var middle = call(editor,path+"&after="+cursor,null,200);
        assertEquals(50,middle.path("rows").size());
        assertNotEquals(cursor,middle.at("/rows/0/id").asString());
        cursor = middle.path("next").asString();
        assertEquals(middle.at("/rows/49/id").asString(),cursor);
        var last = call(editor,path+"&after="+cursor,null,200);
        assertEquals(1,last.path("rows").size());
        assertNotEquals(cursor,last.at("/rows/0/id").asString());
        assertTrue(last.path("next").isNull());
    }

    private void checkMissingReceipt(Page editor, PlatformDatabase platform, PlatformDatabase business) throws Exception {
        for (String outcome : List.of("IN_PROGRESS","UNKNOWN","COMMITTED")) {
            UUID operation = UUID.randomUUID();
            platform.query("""
                    insert into operation(id,subject,application,version,publication_revision,scope,key,input_digest,
                                          expected_rows,correlation_id,outcome,settled_at)
                    select '%s','%s','ops',1,revision,'orders',gen_random_uuid(),repeat('a',64),1,gen_random_uuid(),
                           '%s',case when '%s'='IN_PROGRESS' then null else now() end
                    from publication where application='ops'
                    """.formatted(operation,subjects.get("east"),outcome,outcome));
            var result = call(editor,HUB+"operations?id="+operation,null,200);
            assertEquals(outcome.equals("COMMITTED") ? "UNKNOWN" : outcome,result.at("/0/outcome").asString());
            assertEquals(outcome,platform.query("select outcome from operation where id='"+operation+"'"));
        }
        assertEquals("11", business.query("select count(*) from annper_evidence.receipt"));
    }

    private JsonNode checkPermissionApproval(Page maker) {
        var state = call(maker, STUDIO, command("create",call(maker,STUDIO,null,200)),200);
        var definition = JSON.readTree(state.at("/draft/content").asString());
        for (var screen : definition.at("/policy/screens")) {
            if ("orders".equals(screen.path("id").asString())) ((ObjectNode)screen.path("options")).put("Save",false);
        }
        state = call(maker,STUDIO,command("save",state).put("document",definition.toString()),200);
        assertTrue(state.at("/draft/areas").toString().contains("SECURITY"));
        var reviewer = login("layout");
        state = call(reviewer,STUDIO,command("review",state).put("area","LAYOUT"),200);
        call(maker,STUDIO,command("publish",state),403);
        call(maker,STUDIO,command("schedule",state).put("scheduledAt",
                java.time.Instant.now().plusSeconds(300).toString()),403);
        reviewer.close();
        var security = login("policy");
        state = call(security,STUDIO,command("review",state).put("area","SECURITY"),200);
        security.close();
        var published = call(maker,STUDIO,command("publish",state),200);
        var rollback = call(maker,STUDIO,command("rollback",published).put("version",1),200);
        assertEquals(published.path("revision"),rollback.path("revision"));
        assertEquals(published.path("published"),rollback.path("published"));
        assertTrue(rollback.at("/draft/areas").toString().contains("SECURITY"));
        return rollback;
    }

    private Page login(String name) {
        return login(name, browser.newPage());
    }

    private Page login(String name, Page page) {
        page.navigate(origin+"/auth/login");
        assertTrue(page.url().startsWith(issuer+"/protocol/"));
        page.locator("#username").fill(name);
        page.locator("#password").fill(password);
        page.locator("#kc-login").click();
        page.waitForURL(origin+"/workspace/");
        return page;
    }

    private record Read(String tag, String body) {}

    private static Read conditional(Page page, String path, String tag, int expected) {
        var reply = (List<?>)page.evaluate("""
                async ([url,tag]) => {
                  const result = await fetch(url,{cache:'no-store', headers:tag ? {'If-None-Match':tag} : {}})
                  return [result.status, result.headers.get('ETag') || '', await result.text(),
                          result.headers.get('X-Correlation-ID'),result.headers.get('Cache-Control')]
                }
                """,List.of(path,tag));
        assertEquals(expected,reply.getFirst(),path);
        assertNotNull(UUID.fromString(reply.get(3).toString()));
        assertTrue(reply.get(4).toString().contains("no-store"));
        var response = new Read(reply.get(1).toString(),reply.get(2).toString());
        if (expected == 304) {
            assertEquals(tag,response.tag());
            assertEquals("",response.body());
        } else if (!tag.isEmpty()) assertNotEquals(tag,response.tag());
        return response;
    }

    private static JsonNode call(Page page, String path, Object body, int expected) {
        return call(page, path, body == null ? "GET" : "POST", body, expected);
    }

    private static JsonNode call(Page page, String path, String method, Object body, int expected) {
        var reply = page.evaluate("""
                async ([url,method,json]) => {
                  const result = await fetch(url,method === 'GET' ? {} : {method,referrerPolicy:'origin',
                    headers:{'Content-Type':'application/json','X-Annper-CSRF':'change'},body:json || undefined})
                  return [result.status, await result.text()]
                }
                """, List.of(path, method, body == null ? "" : JSON.writeValueAsString(body)));
        var result = (List<?>) reply;
        assertEquals(expected, result.getFirst(), path.split("\\?")[0]);
        return JSON.readTree(result.get(1).toString());
    }

    private static ObjectNode command(String name, JsonNode state) {
        var cmd = JSON.createObjectNode().put("action", name).put("reason","Rehearsal " + name);
        if (state != null) {
            cmd.put("revision",state.path("revision").asString());
            if (state.path("draft").isObject()) {
                cmd.put("generation",state.at("/draft/generation").asString());
                cmd.put("digest",state.at("/draft/digest").asString());
            }
        }
        return cmd;
    }

    private void checkWorkspace(Page east, Page visitor, PlatformDatabase platform) throws Exception {
        String digest = call(east, SESSION, null, 200).at("/applications/0/definitionVersion").asString();
        String version = "?definitionVersion=" + digest;
        String filters = "/api/v1/preferences/filters/ops.daily.orders" + version;
        call(visitor, filters, null, 403);
        call(visitor, filters + "&revision=0", "PUT", Map.of("status", "Draft"), 403);
        call(east, filters + "&subject=visitor", null, 422);
        call(east, filters + "&revision=0&revision=1", "DELETE", null, 422);
        call(east, filters + "&revision=01", "DELETE", null, 422);
        call(east, "/api/v1/messages" + version + "&subject=visitor", null, 422);
        call(east, "/api/v1/messages?definitionVersion=" + "0".repeat(64), null, 409);
        assertEquals(403, east.evaluate("""
                async url => (await fetch(url,{method:'DELETE', referrerPolicy:'origin'})).status
                """, filters + "&revision=0"));
        assertEquals("0", call(east, filters, null, 200).path("revision").asString());
        for (var invalid : List.of(Map.of("from","no"), Map.of("status","unknown"), Map.of("region","unknown"),
                Map.of("search","a".repeat(129)), Map.of("customer","O1"), Map.of("hideCancelled","false"))) {
            call(east, filters + "&revision=0", "PUT", invalid, 422);
        }
        click(east,"Save applied filters");
        east.getByText("Filters saved.").waitFor();
        var saved = call(east, filters, null, 200);
        assertEquals("1", saved.path("revision").asString());
        assertEquals("Confirmed", saved.at("/filters/status").asString());
        call(east, filters + "&revision=0", "PUT", Map.of("status","Draft"), 409);
        call(east, filters + "&revision=0", "DELETE", null, 409);
        var message = UUID.randomUUID();
        platform.query("""
                insert into workspace_notice(id,application,recipient,kind,body,expires_at)
                values ('%s','ops','%s','dialogNotice','Review the daily register',now()+interval '1 hour')
                """.formatted(message, subjects.get("east")));
        String ack = "/api/v1/messages/" + message + "/acknowledgement" + version;
        assertEquals(0, call(visitor,"/api/v1/messages"+version,null,200).size());
        call(visitor, ack, Map.of(), 404);
        east.reload();
        east.getByText("Review the daily register").waitFor();
        click(east,"Acknowledge");
        east.getByText("No messages.").waitFor();
        east.keyboard().press("Escape");
        call(east, ack, Map.of(), 200);
        assertEquals(0, call(east,"/api/v1/messages"+version,null,200).size());
        east.getByText("O52", new Page.GetByTextOptions().setExact(true)).waitFor();
        assertEquals(1, east.locator("tbody tr").count());
        click(east,"Filter (1 active)");
        click(east,"Reset saved filters");
        east.getByText("Saved filters reset.", new Page.GetByTextOptions().setExact(false)).waitFor();
        assertEquals("2",call(east,filters,null,200).path("revision").asString());
        call(east, filters + "&revision=1", "PUT", Map.of("status","Draft"), 409);
    }

    private static String grantId(JsonNode state, String subject, String role) {
        for (var grant : state.path("grants")) {
            if (subject.equals(grant.path("subject").asString()) && role.equals(grant.path("role").asString())) {
                assertEquals("Rehearsal propose", grant.path("proposalReason").asString());
                return grant.path("grantId").asString();
            }
        }
        throw new AssertionError("Expected role proposal");
    }

    private void journey(PlatformDatabase platform, PlatformDatabase business, List<String> editors, boolean inventory) throws Exception {
        Page first = login("first"), second = login("second");
        call(first, SESSION, null, 403);
        for (var grant : Map.of("maker","CONFIGURATOR","security","SECURITY","layout","REVIEW_LAYOUT",
                "connection","REVIEW_CONNECTION","policy","REVIEW_SECURITY","support","SUPPORT").entrySet()) {
            var request = command("propose",null).put("subject",subjects.get(grant.getKey())).put("role",grant.getValue());
            var proposal = call(first, STUDIO,request,200);
            request.put("action","approveGrant");
            call(second, STUDIO,request,409);
            request.put("grantId",grantId(proposal,subjects.get(grant.getKey()),grant.getValue()));
            call(first, STUDIO,request,403);
            call(second, STUDIO,request,200);
        }
        first.close();
        second.close();
        Page maker = login("maker"), security = login("security");
        maker.navigate(origin + "/studio/");
        approveDialog(maker, "Create draft");
        checkDesigner(maker);
        maker.getByLabel("Orders title").fill("Order register EU");
        capture(maker, "studio");
        approveDialog(maker, "Save draft");
        var state = call(maker, STUDIO, null, 200);
        if (inventory) {
            var preview = call(maker,STUDIO+"/preview",previewRequest(state).put("screen","inventory"),200);
            assertEquals("Sample warehouse",preview.at("/rows/0/warehouse").asString());
            assertFalse(preview.path("options").toString().contains("Save"));
            if (editors.contains("adder")) {
                for (String id : List.of("regions","sales","associations")) {
                    var sample = call(maker,STUDIO+"/preview",previewRequest(state).put("screen",id),200);
                    assertEquals(1,sample.path("rows").size());
                    assertFalse(sample.path("options").toString().contains("Remove"));
                }
            }
        } else if (editors.isEmpty()) checkPreview(platform, business, maker, security, state);
        var definition = (ObjectNode) JSON.readTree(state.at("/draft/content").asString());
        var users = ((ObjectNode) definition.path("policy")).putArray("users");
        for (String name : List.of("east","visitor")) {
            var user = users.addObject().put("subject",subjects.get(name)).put("active",true).put("preferred",true);
            user.putArray("roles").addObject().put("application","ops").put("id",name.equals("east")?"editor":"reader");
            user.putArray("overrides");
        }
        var save = command("save",state).put("document",definition.toString());
        call(maker,STUDIO,save,403);
        security.navigate(origin + "/studio/");
        click(security, "Roles and users");
        var reader = security.locator("details:has(> summary:text-is('reader'))");
        reader.locator("summary").click();
        var orderGrants = reader.locator("div:has(> strong:text-is('orders'))");
        orderGrants.getByLabel("Search").uncheck();
        orderGrants.getByLabel("Filter").uncheck();
        for (String name : List.of("east", "visitor")) {
            security.getByLabel("Subject").fill(subjects.get(name));
            security.locator("select").first().selectOption(name.equals("east") ? "editor" : "reader");
            click(security, "Add user");
        }
        approveDialog(security, "Save draft");
        state = call(security,STUDIO,null,200);
        call(security,STUDIO,save,409);
        if (editors.isEmpty()) {
            var preview = previewRequest(state).put("screen","orders");
            var projected = call(maker, STUDIO + "/preview", preview, 200);
            assertFalse(projected.path("options").toString().contains("Filter"));
            assertFalse(projected.toString().contains(subjects.get("visitor")));
            call(maker, STUDIO + "/preview", preview.put("generation", save.path("generation").asString()), 409);
        }
        if (!editors.isEmpty()) {
            var expanded = (ObjectNode) JSON.readTree(state.at("/draft/content").asString());
            var members = (tools.jackson.databind.node.ArrayNode) expanded.at("/policy/users");
            for (String name : editors) {
                var user = members.addObject().put("subject", subjects.get(name)).put("active", true).put("preferred", true);
                user.putArray("roles").addObject().put("application","ops").put("id","editor");
                var overrides = user.putArray("overrides");
                if (name.equals("adder") || name.equals("remover")) {
                    var grant = overrides.addObject();
                    grant.putObject("screen").put("application","ops").put("id","associations");
                    grant.putArray("options").add("Save").add(name.equals("adder") ? "Add" : "Remove");
                } else if (name.equals("salesonly") || name.equals("ordersonly")) {
                    for (var screen : expanded.at("/policy/screens")) {
                        String id = screen.path("id").asString();
                        if (name.equals(id + "only")) continue;
                        var deny = overrides.addObject();
                        deny.putObject("screen").put("application","ops").put("id",id);
                        deny.putArray("options");
                    }
                }
            }
            state = call(security, STUDIO, command("save",state).put("document",expanded.toString()), 200);
        }
        call(maker,STUDIO,command("publish",state),403);
        for (var review : Map.of("layout","LAYOUT","connection","CONNECTION","policy","SECURITY").entrySet()) {
            var reviewer = login(review.getKey());
            reviewer.navigate(origin + "/studio/");
            click(reviewer, "Review");
            approveDialog(reviewer, "Approve");
            state = call(reviewer,STUDIO,null,200);
            reviewer.close();
        }
        var publish = command("publish",state);
        maker.reload();
        approveDialog(maker,"Publish");
        call(maker,STUDIO,publish,409);
        maker.close();
        if (!editors.isEmpty() || inventory) {
            security.close();
            return;
        }
        Page east = login("east", browser.newContext().newPage()), visitor = login("visitor");
        east.getByText("£1,420.05").waitFor();
        east.getByText("Harbour Mill").first().waitFor();
        String publishedDigest = call(east,SESSION,null,200).at("/applications/0/definitionVersion").asString();
        String customers = HUB+"customers/rows?definitionVersion="+publishedDigest;
        String layout = HUB+"layout?definitionVersion="+publishedDigest;
        var layoutTag = conditional(east,layout,"",200).tag();
        assertFalse(layoutTag.isBlank());
        conditional(east,layout,layoutTag,304);
        assertFalse(conditional(visitor,layout,layoutTag,200).body().contains("creditLimit"));
        conditional(east,layout.replace(publishedDigest,"0".repeat(64)),layoutTag,409);
        var firstRead = conditional(east,customers,"",200);
        assertTrue(firstRead.body().contains("creditLimit"));
        assertFalse(firstRead.tag().isBlank());
        conditional(east,customers,firstRead.tag(),304);
        assertFalse(conditional(visitor,customers,firstRead.tag(),200).body().contains("creditLimit"));
        assertFalse(conditional(east,customers+"&lookup=true",firstRead.tag(),200).body().contains("creditLimit"));
        var fresh = conditional(east,customers+"&refresh=true",firstRead.tag(),200);
        assertFalse(fresh.tag().isBlank());
        conditional(east,customers,fresh.tag(),304);
        var orderPath = HUB+"orders/rows?definitionVersion="+publishedDigest;
        var orderTag = conditional(east,orderPath,"",200).tag();
        assertFalse(orderTag.isBlank());
        conditional(east,orderPath,orderTag,304);
        conditional(east,orderPath+"&status=Confirmed",orderTag,200);
        assertEquals("O51",call(east,orderPath+"&search=Harbour%20Mill",null,200).at("/rows/0/id").asString());
        capture(east, "orders");
        click(east,"Filter");
        east.getByRole(AriaRole.SEARCH).getByLabel("Status").selectOption("Confirmed");
        click(east,"Apply");
        east.locator("tbody tr").first().waitFor();
        east.waitForFunction("() => document.querySelectorAll('tbody tr').length === 1");
        assertTrue(east.locator("tbody").innerText().contains("O52"));
        checkWorkspace(east, visitor, platform);
        click(east,"Filter (1 active)");
        click(east,"Remove filter: Status Confirmed");
        east.getByText("£1,420.05").waitFor();
        assertEquals("Order register EU", east.evaluate("() => document.activeElement.textContent"));
        click(east,"Customer records");
        east.getByLabel("Credit limit").waitFor();
        var opener = east.context().newPage();
        opener.navigate(origin + "/workspace/?screen=customers");
        var detached = east.context().waitForPage(() -> opener.getByRole(AriaRole.LINK,
                new Page.GetByRoleOptions().setName("Detach")).click());
        detached.getByLabel("Phone").waitFor();
        assertNull(detached.evaluate("() => window.opener"));
        opener.close();
        capture(east, "customers");
        click(east,"Edit");
        east.locator("dialog").getByLabel("Phone").fill("0202");
        click(east,"Save");
        east.getByText("Saved C41").waitFor();
        // The worker is stopped. Bypass both the changed dataset and its dependants until delivery.
        var changed = conditional(east,customers,fresh.tag(),200);
        assertTrue(changed.body().contains("0202"));
        assertTrue(changed.tag().isEmpty());
        assertTrue(conditional(east,orderPath,orderTag,200).tag().isEmpty());
        detached.waitForFunction("() => [...document.querySelectorAll('input[readonly]')].some(i => i.value === '0202')");
        click(detached, "Reattach");
        assertTrue(!detached.url().contains("detached="));
        click(detached, "Order register EU");
        detached.getByText("£1,420.05").waitFor();
        detached.close();
        click(visitor,"Customer records");
        visitor.getByLabel("Phone").waitFor();
        assertEquals(0, visitor.getByLabel("Credit limit").count());
        assertEquals(0, visitor.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Edit").setExact(true)).count());
        call(east,STUDIO,null,403);
        String digest = call(east,SESSION,null,200).at("/applications/0/definitionVersion").asString();
        String version = "?definitionVersion=" + digest;
        for (String invalid : List.of("&status=invalid","&region=no","&from=bad","&search="+"x".repeat(129),
                "&after=C41","&unknown=a","&status=Draft&status=Draft")) {
            call(east,HUB+"orders/rows"+version+invalid,null,422);
        }
        call(east,HUB+"orders/rows",null,422);
        call(east,HUB+"other/rows"+version,null,403);
        call(east,HUB+"operations?dataset=orders",null,422);
        call(east,HUB+"operations?id=bad",null,422);
        call(east,HUB+"operations?id=one&id=two",null,422);
        for (var invalid : List.of(Map.of(),Map.of("key","k"),Map.of("key","k","changes",java.util.Collections.nCopies(101,Map.of())))) {
            call(east,HUB+"orders/changes",invalid,422);
        }
        for (var invalid : List.of("[null]","[{}]","[{\"action\":\"UPDATE\"}]")) {
            var request = batch(digest,"UPDATE","O51","3",Map.of("owner","New"));
            request.set("changes",JSON.readTree(invalid));
            call(east,HUB+"orders/changes",request,422);
        }
        assertEquals("O51",call(east,HUB+"orders/rows"+version
                +"&customer=C41&from=2026-11-04&search=Receiving&hideCancelled=true",null,200).at("/rows/0/id").asString());
        assertEquals("O52",call(east,HUB+"orders/rows"+version+"&after=O51",null,200).at("/rows/0/id").asString());
        call(east,HUB+"orders/changes",Map.of("key",UUID.randomUUID().toString(),"changes",List.of()),422);
        call(east,HUB+"orders/changes",batch(digest,"UPDATE","O51","0",Map.of("owner","New")),422);
        call(east,HUB+"orders/changes",batch(digest,"UPDATE","O51","1",Map.of("region","UK")),403);
        call(east,HUB+"orders/changes",batch(digest,"INSERT","O51",null,Map.of()),422);
        call(east,HUB+"orders/changes",batch(digest,"DELETE","C41","1",Map.of()),422);
        call(east,HUB+"orders/changes",batch(digest,"UPDATE","O51","1",Map.of("amount",12)),422);
        var refused = east.evaluate("""
                async body => (await fetch('/api/v1/hub/orders/changes', {method:'POST',referrerPolicy:'origin',
                    headers:{'Content-Type':'application/json'},body})).status
                """, batch(digest,"DELETE","O51","1",Map.of()).toString());
        assertEquals(403,refused);
        var orders = call(east,HUB+"orders/rows"+version,null,200).path("rows");
        assertEquals(2,orders.size());
        assertEquals("1420.05",orders.get(0).path("amount").asString());
        assertEquals("O52",call(east,HUB+"orders/rows"+version+"&status=Confirmed",null,200).at("/rows/0/id").asString());
        assertEquals(0,call(east,HUB+"orders/rows"+version+"&region=UK",null,200).path("rows").size());
        assertEquals("O53",call(visitor,HUB+"orders/rows"+version,null,200).at("/rows/0/id").asString());
        for (var query : List.of("&search=Stores","&status=Confirmed","&from=2026-11-01","&region=UK",
                "&customer=C42","&hideCancelled=true","&search=Stores&region=UK")) {
            call(visitor,HUB+"orders/rows"+version+query,null,403);
        }
        assertFalse(call(visitor,HUB+"customers/rows"+version,null,200).toString().contains("creditLimit"));
        assertFalse(call(visitor,HUB+"layout"+version,null,200).toString().contains("creditLimit"));
        call(east,HUB+"layout?definitionVersion="+"0".repeat(64),null,409);
        var customer = Map.of("name","Sample","segment","Retail","email","user@example.test","creditLimit","12.50",
                "active",true,"accountManager","E1");
        var create = batch(digest,"INSERT",null,null,customer);
        call(visitor,HUB+"customers/changes",create,403);
        var created = call(east,HUB+"customers/changes",create,200);
        assertEquals("COMMITTED",created.path("outcome").asString());
        assertEquals(created,call(east,HUB+"customers/changes",create,200));
        String id = created.at("/rows/0/id").asString();
        check(east,"customers",batch(digest,"UPDATE",id,"1",Map.of("phone","0202")),"COMMITTED");
        check(east,"customers",batch(digest,"UPDATE",id,"1",Map.of("phone","0203")),"CONFLICT");
        var order = Map.of("customer",id,"product","P1","orderDate","2026-11-04","amount","0.00","status","Draft","owner","Test");
        var added = call(east,HUB+"orders/changes",batch(digest,"INSERT",null,null,order),200);
        assertEquals("COMMITTED",added.path("outcome").asString());
        String oid = added.at("/rows/0/id").asString();
        check(east,"orders",batch(digest,"UPDATE",oid,"1",Map.of("amount","12.01")),"COMMITTED");
        check(east,"orders",batch(digest,"DELETE",oid,"2",Map.of()),"COMMITTED");
        check(east,"customers",batch(digest,"DELETE",id,"2",Map.of()),"COMMITTED");
        assertEquals("7",business.query("select count(*) from annper_evidence.receipt"));
        checkDiagnostics(platform, east, security);
        call(security,STUDIO,command("terminate",null).put("subject",subjects.get("east")),200);
        conditional(east,layout,layoutTag,401);
        call(east,SESSION,null,401);
        var logout = (String) visitor.evaluate("""
                async () => (await (await fetch('/auth/logout',{method:'POST',referrerPolicy:'origin',
                   headers:{'X-Annper-CSRF':'logout','X-Annper-Provider':'end'}})).json()).location
                """);
        assertTrue(logout.startsWith(issuer+"/protocol/openid-connect/logout?"));
        visitor.navigate(logout);
        if (visitor.locator("#kc-logout").count() > 0) visitor.locator("#kc-logout").click();
        visitor.navigate(origin+"/auth/login");
        visitor.locator("#username").waitFor();
    }

    private void checkScreenIsolation() {
        var sales = browser.newPage();
        var reads = new java.util.ArrayList<String>();
        sales.onRequest(request -> {
            var path = java.net.URI.create(request.url()).getPath();
            if (path.startsWith(HUB) && path.endsWith("/rows")) reads.add(path);
        });
        login("salesonly", sales);
        sales.locator("table[aria-label='Actual against target'] tbody").getByText("£9,002.25").waitFor();
        assertEquals(List.of(HUB + "sales/rows"), reads);
        var app = call(sales,SESSION,null,200).at("/applications/0");
        assertEquals(1,app.path("screens").size());
        String version = "?definitionVersion=" + app.path("definitionVersion").asString();
        var layout = call(sales,HUB+"layout"+version,null,200);
        assertEquals(1,layout.path("screens").size());
        assertEquals("sales",layout.at("/screens/0/id").asString());
        assertEquals(0,layout.path("lookups").size());
        assertEquals(0,layout.path("codes").size());
        for (var dataset : List.of("orders","customers","products","employees","inventory","regions","associations")) {
            call(sales,HUB+dataset+"/rows"+version,null,403);
            call(sales,HUB+dataset+"/rows"+version+"&lookup=true",null,403);
        }
        sales.close();

        var orders = login("ordersonly");
        orders.getByText("Harbour Mill").first().waitFor();
        call(orders,HUB+"customers/rows"+version,null,403);
        call(orders,HUB+"employees/rows"+version,null,403);
        var labels = call(orders,HUB+"customers/rows"+version+"&lookup=true",null,200).path("rows");
        assertTrue(labels.size() > 0);
        for (var label : labels) {
            assertEquals(3,label.size());
            assertTrue(label.has("id") && label.has("name") && label.has("active"));
        }
        orders.close();
    }

    private void checkRegionalScreens(PlatformDatabase business) throws Exception {
        checkScreenIsolation();
        Page editor = login("east"), visitor = login("visitor");
        String version = call(editor,SESSION,null,200).at("/applications/0/definitionVersion").asString();
        String query = "/rows?definitionVersion=" + version;
        assertEquals(0,call(visitor,HUB+"regions"+query+"&id=R1",null,200).path("rows").size());
        assertEquals(1,call(visitor,HUB+"sales"+query,null,200).path("rows").size());
        String links = HUB+"associations"+query;
        call(editor,links,null,422);
        call(editor,links+"&customer=C41&id=A42.1",null,422);
        assertEquals(0,call(visitor,links+"&customer=C41",null,200).path("rows").size());
        assertEquals(0,call(editor,links+"&customer=C43",null,200).path("rows").size());
        click(editor,"Regional hierarchy");
        var root = editor.getByRole(AriaRole.BUTTON,
                new Page.GetByRoleOptions().setName("European operations").setExact(true));
        root.press("ArrowRight");
        editor.keyboard().press("ArrowRight");
        assertEquals("Rhine depot",editor.evaluate("document.activeElement.innerText"));
        editor.keyboard().press("Enter");
        editor.getByText("Dana Berg").waitFor();
        click(editor,"Collapse Distribution");
        click(editor,"Refresh");
        editor.locator("dl[aria-label='Region details']").getByText("Lee Cove").waitFor();
        assertEquals(0,editor.getByRole(AriaRole.BUTTON,new Page.GetByRoleOptions().setName("Rhine depot")).count());
        click(editor,"Expand Distribution");
        capture(editor,"regions");
        ShellChecks.scan(editor);
        click(editor,"Sales performance");
        editor.getByLabel("Period").selectOption("3");
        var sales = editor.locator("table[aria-label='Actual against target'] tbody");
        sales.getByText("£9,002.25").waitFor();
        assertEquals(3,sales.locator("tr").count());
        capture(editor,"sales");
        ShellChecks.scan(editor);
        String changes = HUB + "associations/changes";
        var remove = batch(version,"UPDATE","A41.1","1",Map.of("linked",false));
        var add = batch(version,"UPDATE","A41.2","1",Map.of("linked",true));
        call(visitor,changes,remove,403);
        var adder = login("adder");
        var remover = login("remover");
        call(adder,changes,remove,403);
        call(remover,changes,add,403);
        for (Page page : List.of(adder,remover,visitor)) {
            click(page,"Customer products");
            assertEquals(page == remover,page.getByLabel("Assigned · Slate tile").isEnabled());
            assertEquals(page == adder,page.getByLabel("Assigned · Copper sheet").isEnabled());
        }
        call(editor,changes,batch(version,"UPDATE","A41.1","1",Map.of("linked","false")),422);
        for (String other : List.of("A41.1","A42.2","A41.2")) {
            var batch = remove.deepCopy();
            ((tools.jackson.databind.node.ArrayNode)batch.path("changes")).add(
                    batch(version,"UPDATE",other,"9",Map.of("linked",true)).at("/changes/0"));
            if (other.equals("A41.2")) assertEquals("CONFLICT",call(editor,changes,batch,200).path("outcome").asString());
            else call(editor,changes,batch,422);
        }
        String snapshot = "select string_agg(id||':'||linked||':'||version,',' order by id) from ops.customer_product where customer=41";
        assertEquals("1:true:1,2:false:1",business.query(snapshot));
        assertEquals("0",business.query("select count(*) from annper_evidence.receipt"));
        click(editor,"Customer products");
        editor.getByLabel("Assigned · Slate tile").uncheck();
        editor.getByLabel("Assigned · Copper sheet").check();
        capture(editor,"customer-products");
        ShellChecks.scan(editor);
        click(editor,"Save");
        editor.getByText("Customer products saved.",new Page.GetByTextOptions().setExact(false)).waitFor();
        assertEquals("1:false:2,2:true:2",business.query(snapshot));
        assertEquals("1",business.query("select count(*) from annper_evidence.receipt"));
        assertEquals("2",business.query("select count(*) from annper_evidence.changed_row"));
    }

    private void checkInventory(PlatformDatabase platform, PlatformDatabase business) throws Exception {
        var editor = login("east");
        var peer = login("east");
        var reader = login("visitor");
        String version = call(editor,SESSION,null,200).at("/applications/0/definitionVersion").asString();
        String query = HUB + "inventory/rows?definitionVersion=" + version;
        String changes = HUB + "inventory/changes";
        call(editor,query,null,422);
        call(editor,query+"&product=C1",null,422);
        call(editor,query+"&product=P1&product=P2",null,422);
        assertEquals(2,call(editor,query+"&product=P1",null,200).path("rows").size());
        assertEquals("I74",call(reader,query+"&product=P1",null,200).at("/rows/0/id").asString());
        click(reader,"Inventory by product");
        reader.getByText("Western depot").waitFor();
        assertEquals(0,reader.locator("input[aria-label^='Available']").count());
        var accepted = batch(version,"UPDATE","I73","1",Map.of("available","26")).put("product","P2");
        call(reader,changes,accepted,403);
        call(editor,changes,batch(version,"UPDATE","I71","1",Map.of("available","26")),422);
        call(editor,changes,batch(version,"UPDATE","I71","1",Map.of("reserved","0")).put("product","P1"),403);
        call(editor,changes,batch(version,"DELETE","I71","1",Map.of()).put("product","P1"),403);
        call(editor,changes,batch(version,"INSERT",null,null,Map.of("available","26")).put("product","P1"),403);
        for (String bad : List.of("-1","1.5","9223372036854775808")) {
            call(editor,changes,batch(version,"UPDATE","I71","1",Map.of("available",bad)).put("product","P1"),422);
        }
        // Available alone fits int64, but available plus reserved would overflow the generated column.
        var overflow = batch(version,"UPDATE","I71","1",Map.of("available","9223372036854775807")).put("product","P1");
        assertEquals("REJECTED",call(editor,changes,overflow,200).path("outcome").asString());
        for (String id : List.of("I73","I74")) {
            var mixed = batch(version,"UPDATE","I71","1",Map.of("available","300")).put("product","P1");
            ((tools.jackson.databind.node.ArrayNode)mixed.path("changes")).add(
                    batch(version,"UPDATE",id,"1",Map.of("available","23")).at("/changes/0"));
            assertEquals("CONFLICT",call(editor,changes,mixed,200).path("outcome").asString());
        }
        assertEquals("39|1",business.query("select available,version from ops.stock where id=71"));
        assertEquals("0",business.query("select count(*) from annper_evidence.receipt"));
        for (Page page : List.of(editor,peer)) {
            click(page,"Inventory by product");
            page.getByLabel("Available · Central depot").waitFor();
        }
        var first = editor.getByLabel("Available · Central depot");
        first.fill("-1");
        editor.getByText("Enter a non-negative whole number",new Page.GetByTextOptions().setExact(false)).waitFor();
        first.fill("28");
        editor.getByLabel("Available · South depot").fill("11");
        editor.getByText("2 stock locations · Total available 39").waitFor();
        click(editor,"Next");
        editor.keyboard().press("Escape");
        assertEquals("28",first.inputValue());
        peer.getByLabel("Available · South depot").fill("9");
        click(peer,"Save");
        peer.getByText("Stock saved.",new Page.GetByTextOptions().setExact(false)).waitFor();
        click(editor,"Save");
        editor.getByText("South depot · Original 8 · Current 9 · Proposed 11").waitFor();
        assertEquals("39|1",business.query("select available,version from ops.stock where id=71"));
        capture(editor,"inventory-conflict");
        ShellChecks.scan(editor);
        click(editor,"Keep proposed changes");
        // Let PostgreSQL commit, but hold the HTTP reply while another window opens product 2.
        var cdp = editor.context().newCDPSession(editor);
        var held = new java.util.concurrent.atomic.AtomicReference<String>();
        cdp.on("Fetch.requestPaused", event -> held.set(event.get("requestId").getAsString()));
        cdp.send("Fetch.enable", com.google.gson.JsonParser.parseString("""
                {"patterns":[{"urlPattern":"*/hub/inventory/changes","requestStage":"Response"}]}
                """).getAsJsonObject());
        click(editor,"Save");
        editor.waitForCondition(() -> held.get() != null);
        click(peer,"Next");
        peer.getByText("1 stock location · Total available 60").waitFor();
        var resume = new com.google.gson.JsonObject();
        resume.addProperty("requestId",held.get());
        cdp.send("Fetch.continueRequest",resume);
        cdp.detach();
        editor.getByText("Stock saved.",new Page.GetByTextOptions().setExact(false)).waitFor();
        assertEquals("60",peer.getByLabel("Available · Central depot").inputValue());
        assertEquals("60|1",business.query("select available,version from ops.stock where id=73"));
        assertEquals("71|28|35|2\n72|11|23|3",business.query(
                "select id,available,on_hand,version from ops.stock where product=1 and region='EU' order by id").replace("\r\n","\n"));
        var result = call(editor,changes,accepted,200);
        assertEquals("COMMITTED",result.path("outcome").asString());
        assertEquals(result,call(editor,changes,accepted,200));
        call(editor,changes,accepted.put("product","P1"),409);
        click(editor,"Next");
        editor.getByText("1 stock location · Total available 26").waitFor();
        assertEquals("3",business.query("select count(*) from annper_evidence.receipt"));
        assertEquals("4",business.query("select count(*) from annper_evidence.changed_row"));
        assertEquals("3",platform.query("select count(*) from operation where scope='inventory' and outcome='COMMITTED'"));
        assertEquals("12|1",business.query("select available,version from ops.stock where id=74"));
    }

    private static ObjectNode previewRequest(JsonNode state) {
        return JSON.createObjectNode().put("role","reader").put("screen","customers")
                .put("revision",state.path("revision").asString()).put("generation",state.at("/draft/generation").asString())
                .put("digest",state.at("/draft/digest").asString());
    }

    private static void checkPreview(PlatformDatabase platform, PlatformDatabase business, Page maker,
                                     Page security, JsonNode state) throws Exception {
        String route = STUDIO + "/preview";
        assertTrue(state.path("canPreview").asBoolean());
        call(security,route,previewRequest(state),403);
        for (String key : List.of("revision","generation","digest"))
            call(maker,route,previewRequest(state).put(key,"stale"),409);
        call(maker,route,previewRequest(state).put("role","ADMIN"),422);
        call(maker,route,previewRequest(state).put("screen","employees"),422);
        var reader = call(maker,route,previewRequest(state),200);
        assertEquals("Sample customer",reader.at("/rows/0/name").asString());
        assertFalse(reader.toString().contains("creditLimit"));
        assertFalse(reader.toString().contains("Harbour Mill"));
        assertFalse(reader.path("options").toString().contains("Save"));
        var editor = call(maker,route,previewRequest(state).put("role","editor"),200);
        assertEquals("500.00",editor.at("/rows/0/creditLimit").asString());
        assertTrue(editor.path("options").toString().contains("Save"));
        assertEquals(403, maker.evaluate("""
                async body => (await fetch('/api/v1/studio/preview', {method:'POST',referrerPolicy:'origin',
                    headers:{'Content-Type':'application/json'},body})).status
                """,previewRequest(state).toString()));
        maker.getByText("Save draft completed.").waitFor();
        click(maker,"Preview screen");
        maker.getByText("Order register EU · 2 sample records").waitFor();
        maker.getByText("£125.00").waitFor();
        ShellChecks.scan(maker);
        capture(maker,"preview");
        maker.setViewportSize(1100,768);
        click(maker,"List");
        click(maker,"Customer records");
        click(maker,"Preview");
        click(maker,"Preview screen");
        maker.getByText("Sample customer", new Page.GetByTextOptions().setExact(true)).waitFor();
        var sample = maker.locator("dl");
        assertFalse(sample.innerText().contains("Credit limit"));
        maker.getByLabel("Preview role").selectOption("editor");
        assertEquals(0, sample.count());
        click(maker,"Preview screen");
        sample.getByText("£500.00").waitFor();
        ShellChecks.scan(maker);
        assertEquals("5",platform.query("select count(*) from studio_event where action='preview' and actor='"
                +state.path("subject").asString()+"' and detail like '%"+state.at("/draft/digest").asString()+"'"));
        assertEquals(state,call(maker,STUDIO,null,200));
        assertEquals("0",platform.query("select count(*) from operation"));
        assertEquals("0",business.query("select count(*) from annper_evidence.receipt"));
        maker.setViewportSize(1280,720);
    }

    private static void checkDesigner(Page maker) {
        var viewport = maker.viewportSize();
        maker.setViewportSize(1100, 768);
        click(maker, "List");
        var selected = maker.locator(".screenChoice[aria-pressed=true]");
        assertEquals(true, selected.evaluate("el => el === document.activeElement"));
        maker.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Customer records")).press("Enter");
        var title = maker.getByLabel("Customers title");
        assertEquals(true, title.evaluate("el => el === document.activeElement"));
        title.fill("Draft customers");
        click(maker, "Undo");
        assertEquals("Customer records", title.inputValue());
        click(maker, "Redo");
        assertEquals("Draft customers", title.inputValue());
        click(maker, "Undo");
        click(maker, "List");
        assertEquals("Customer records", selected.innerText());
        assertEquals(true, selected.evaluate("el => el === document.activeElement"));
        click(maker, "Order register");
        maker.setViewportSize(1101, 768);
        assertFalse(maker.locator(".compactPanes").isVisible());
        click(maker, "Amount");
        assertEquals(true, maker.getByLabel("amount label").evaluate("el => el === document.activeElement"));
        maker.setViewportSize(viewport.width, viewport.height);
    }

    private void checkDiagnostics(PlatformDatabase platform, Page editor, Page security) throws Exception {
        String route = STUDIO + "/diagnostics";
        var conflict = platform.query("""
                select id,correlation_id from operation where scope='customers' and outcome='CONFLICT' limit 1
                """).split("[|]");
        var request = Map.of("correlationId", conflict[1]);
        call(editor, route, request, 403);
        call(security, route, request, 403);
        var support = login("support");
        support.navigate(origin + "/studio/");
        call(support, route, Map.of("correlationId","bad"), 422);
        assertEquals(0, call(support, route, Map.of("correlationId", UUID.randomUUID()), 200).path("saves").size());
        var reply = call(support, route, request, 200);
        assertEquals(1, reply.path("saves").size());
        var match = reply.at("/saves/0");
        assertEquals(conflict[0], match.path("operation").asString());
        assertEquals("CONFLICT", match.path("outcome").asString());
        assertEquals("customers", match.path("dataset").asString());
        assertTrue(match.path("subjectRef").asString().matches("[0-9a-f]{24}"));
        assertTrue(Long.parseLong(match.path("durationMs").asString()) >= 0);
        assertEquals(10, match.size());
        assertEquals("NONE", match.path("delivery").asString());
        assertFalse(reply.toString().contains(subjects.get("east")));
        assertFalse(reply.toString().contains("user@example.test"));
        support.getByLabel("Correlation ID").fill(conflict[1]);
        support.getByLabel("Correlation ID").press("Enter");
        support.getByText(conflict[0]).waitFor();
        ShellChecks.scan(support);
        capture(support, "support");
        assertEquals("2|3", platform.query("""
                select count(*) filter(where action='diagnosticDenied'),
                       count(*) filter(where action='diagnosticLookup') from studio_event
                """));
        UUID shared = UUID.randomUUID();
        platform.query("""
                insert into operation(subject, application, version, publication_revision, scope, key, input_digest,
                                      correlation_id, outcome, settled_at, check_attempts)
                select 'support-fixture','ops',1,1,'orders',gen_random_uuid(),repeat('a',64),'%s','UNKNOWN',now(),8
                from generate_series(1,21)
                """.formatted(shared));
        var matches = call(support, route, Map.of("correlationId",shared), 200);
        assertTrue(matches.path("more").asBoolean());
        assertEquals(20, matches.path("saves").size());
        assertEquals("ATTENTION",matches.at("/saves/0/delivery").asString());
        assertFalse(matches.toString().contains("support-fixture"));
        platform.query("""
                create function reject_audit() returns trigger language plpgsql as $$
                begin raise exception 'Private audit failure'; end $$;
                create trigger reject_audit before insert on studio_event for each row execute function reject_audit()
                """);
        try {
            var failed = call(support, route, request, 503);
            assertFalse(failed.has("saves"));
            assertFalse(failed.toString().contains("Private audit failure"));
        } finally { platform.query("drop trigger reject_audit on studio_event"); }
        var administrator = login("first");
        var currentGrant = grantId(call(administrator, STUDIO, null, 200),subjects.get("support"),"SUPPORT");
        call(administrator, STUDIO, command("revoke",null).put("role","SUPPORT")
                .put("subject",subjects.get("support")).put("grantId",currentGrant), 200);
        call(support, route, request, 403);
        assertEquals("3", platform.query("select count(*) from studio_event where action='diagnosticDenied'"));
        administrator.close();
        support.close();
    }

    private static void capture(Page page, String name) {
        ShellChecks.capture(page, "ops-" + name);
    }

    private static void click(Page page, String name) {
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName(name).setExact(true))
                .click(new com.microsoft.playwright.Locator.ClickOptions().setTimeout(10000));
    }

    private static void approveDialog(Page page, String name) {
        click(page, name);
        page.getByLabel("Reason").fill("Browser rehearsal");
        var result = page.waitForResponse(response -> response.url().endsWith(STUDIO)
                && response.request().method().equals("POST"), () -> click(page,"Confirm"));
        assertEquals(200, result.status(), name);
        page.locator("dialog").waitFor(new com.microsoft.playwright.Locator.WaitForOptions()
                .setState(com.microsoft.playwright.options.WaitForSelectorState.DETACHED));
    }

    private static void check(Page page, String dataset, Object body, String outcome) {
        assertEquals(outcome, call(page,HUB+dataset+"/changes",body,200).path("outcome").asString());
    }

    private static ObjectNode batch(String digest, String action, String id, String version, Map<String, ?> fields) {
        var body = JSON.createObjectNode().put("definitionVersion",digest).put("key",UUID.randomUUID().toString());
        body.putArray("changes").addObject().put("action",action).put("id",id).put("version",version)
                .set("fields",JSON.valueToTree(fields));
        return body;
    }
}
