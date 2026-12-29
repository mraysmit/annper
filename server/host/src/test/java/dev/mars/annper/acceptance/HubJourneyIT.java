package dev.mars.annper.acceptance;

import static org.junit.jupiter.api.Assertions.*;

import com.microsoft.playwright.Browser;
import com.microsoft.playwright.BrowserContext;
import com.microsoft.playwright.BrowserType;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.Playwright;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import com.microsoft.playwright.options.AriaRole;
import com.microsoft.playwright.options.SelectOption;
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
    @Timeout(300)
    void authorReviewPublishAndOperate(@TempDir Path root) throws Exception {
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
        for (String name : List.of("first","second","maker","security","layout","connection","policy","east","visitor")) {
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
                        .withStartupTimeout(Duration.ofSeconds(110)));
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
            business.query(Files.readString(Path.of("../adapters/src/main/resources/db/business/V1__provider_receipts.sql")));
            business.query(Files.readString(Path.of("../adapters/src/test/resources/provider/operations_hub.sql")));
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
                try (var host = new Program("host",root,env); var testBrowser = playwright.chromium().launch(options)) {
                    host.awaitLog("Listening on");
                    browser = testBrowser;
                    journey(business);
                    lost = interruptSave(platform, business);
                    schedule();
                }
                var workerEnv = new HashMap<>(platform.settings());
                env.forEach((name,value) -> {
                    if (name.startsWith("ANNPER_BUSINESS_") || name.equals("ANNPER_ADMINISTRATORS"))
                        workerEnv.put(name,value);
                });
                runWithoutHost(root, workerEnv, platform, business);
                try (var restarted = new Program("host",root,env); var fresh = playwright.chromium().launch(options)) {
                    restarted.awaitLog("Listening on");
                    browser = fresh;
                    var profile = new BrowserType.LaunchPersistentContextOptions().setHeadless(true)
                            .setViewportSize(null).setLocale("en-US")
                            .setArgs(List.of("--window-size=1366,900", "--force-device-scale-factor=1",
                                    "--ignore-certificate-errors-spki-list="+pin));
                    if (chrome == null) profile.setChannel("chrome");
                    else profile.setExecutablePath(Path.of(chrome));
                    try (var zoom = playwright.chromium().launchPersistentContext(root.resolve("zoom"), profile)) {
                        recover(platform, business, lost, zoom);
                    }
                }
            }
        }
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
            worker.awaitLog("Receipt or delivery failed");
            assertEquals("0",platform.query("select count(*) from hub_change_event"));
            long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
            while (!platform.query("select count(*) from operation where outcome='COMMITTED'").equals("9")) {
                if (System.nanoTime()>deadline) fail("Recovery must settle even if delivery fails");
                Thread.sleep(200);
            }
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

    private void recover(PlatformDatabase platform, PlatformDatabase business, String id, BrowserContext zoom) throws Exception {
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
        call(maker,STUDIO,command("rollback",call(maker,STUDIO,null,200)).put("version",1),200);
        editor.reload();
        editor.getByRole(AriaRole.BUTTON,new Page.GetByRoleOptions().setName("Order register EU")).waitFor();
        String version = call(editor,SESSION,null,200).at("/applications/0/definitionVersion").asString();
        checkAccessibility(zoom, editor, maker);
        checkPaging(editor, business, version);
        checkMissingReceipt(editor, platform, business);
        platform.query("""
                begin;
                update publication set revision=revision+1 where application='ops';
                update definition_state set state='WITHDRAWN' where application='ops' and state='PUBLISHED';
                commit
                """);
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
    }

    private void checkAccessibility(BrowserContext profile, Page editor, Page maker) {
        for (int scale : List.of(1, 2)) {
            if (scale == 2) {
                var settings = profile.newPage();
                settings.navigate("chrome://settings/appearance");
                settings.locator("#zoomLevel").selectOption(new SelectOption().setLabel("200%"));
                settings.close();
            }
            for (var source : List.of(editor, maker)) {
                profile.clearCookies();
                profile.addCookies(source.context().cookies(origin));
                var page = profile.newPage();
                boolean workspace = source == editor;
                page.navigate(origin + (workspace ? "/workspace/" : "/studio/"));
                page.waitForFunction("scale => devicePixelRatio === scale", scale);
                if (workspace) page.getByText("Harbour Mill").first().waitFor();
                else page.getByLabel("Orders title").waitFor();
                capture(page, (workspace ? "orders-" : "studio-") + scale);
                ShellChecks.scan(page);
                if (workspace) {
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

    private static void checkPaging(Page editor, PlatformDatabase business, String version) throws Exception {
        business.query("""
                insert into ops.orders (partition_id,version,updated_by,updated_at,customer,product,order_date,amount,owner)
                select 'EU',1,'seed',now(),41,1,current_date,10,'PagingCheck' from generate_series(1,101)
                """);
        String path = HUB+"orders/rows?definitionVersion="+version+"&search=PagingCheck";
        var first = call(editor,path,null,200);
        assertEquals(100,first.path("rows").size());
        var cursor = first.path("next").asString();
        assertEquals(first.at("/rows/99/id").asString(),cursor);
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

    private Page login(String name) {
        var page = browser.newPage();
        page.navigate(origin+"/auth/login");
        assertTrue(page.url().startsWith(issuer+"/protocol/"));
        page.locator("#username").fill(name);
        page.locator("#password").fill(password);
        page.locator("#kc-login").click();
        page.waitForURL(origin+"/workspace/");
        return page;
    }

    private static JsonNode call(Page page, String path, Object body, int expected) {
        var reply = page.evaluate("""
                async ([url,json]) => {
                  const result = await fetch(url,json ? {method:'POST',referrerPolicy:'origin',
                    headers:{'Content-Type':'application/json','X-Annper-CSRF':'change'},body:json} : {})
                  return [result.status, await result.text()]
                }
                """, List.of(path, body == null ? "" : JSON.writeValueAsString(body)));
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

    private void journey(PlatformDatabase business) throws Exception {
        Page first = login("first"), second = login("second");
        call(first, SESSION, null, 403);
        for (var grant : Map.of("maker","CONFIGURATOR","security","SECURITY","layout","REVIEW_LAYOUT",
                "connection","REVIEW_CONNECTION","policy","REVIEW_SECURITY").entrySet()) {
            var request = command("propose",null).put("subject",subjects.get(grant.getKey())).put("role",grant.getValue());
            call(first, STUDIO,request,200);
            request.put("action","approveGrant");
            call(first, STUDIO,request,403);
            call(second, STUDIO,request,200);
        }
        first.close();
        second.close();
        Page maker = login("maker"), security = login("security");
        maker.navigate(origin + "/studio/");
        approveDialog(maker, "Create draft");
        maker.getByLabel("Orders title").fill("Order register EU");
        capture(maker, "studio");
        approveDialog(maker, "Save draft");
        var state = call(maker, STUDIO, null, 200);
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
        reader.getByLabel("Search").uncheck();
        reader.getByLabel("Filter").uncheck();
        for (String name : List.of("east", "visitor")) {
            security.getByLabel("Subject").fill(subjects.get(name));
            security.locator("select").first().selectOption(name.equals("east") ? "editor" : "reader");
            click(security, "Add user");
        }
        approveDialog(security, "Save draft");
        state = call(security,STUDIO,null,200);
        call(security,STUDIO,save,409);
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
        Page east = login("east"), visitor = login("visitor");
        east.getByText("£1,420.05").waitFor();
        east.getByText("Harbour Mill").first().waitFor();
        capture(east, "orders");
        click(east,"Filter");
        east.getByLabel("Status").selectOption("Confirmed");
        click(east,"Apply");
        east.locator("tbody tr").first().waitFor();
        east.waitForFunction("() => document.querySelectorAll('tbody tr').length === 1");
        assertTrue(east.locator("tbody").innerText().contains("O52"));
        click(east,"Clear");
        click(east,"Customer records");
        east.getByLabel("Credit limit").waitFor();
        capture(east, "customers");
        click(east,"Edit");
        east.locator("dialog").getByLabel("Phone").fill("0202");
        click(east,"Save");
        east.getByText("Saved C41").waitFor();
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
        call(security,STUDIO,command("terminate",null).put("subject",subjects.get("east")),200);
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

    private static void capture(Page page, String name) {
        page.screenshot(new Page.ScreenshotOptions().setPath(Path.of("target","shells","ops-"+name+".png")));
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
