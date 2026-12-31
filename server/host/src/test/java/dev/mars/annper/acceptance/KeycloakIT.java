package dev.mars.annper.acceptance;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microsoft.playwright.BrowserType;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.Playwright;
import dev.mars.annper.api.PublicationChecks;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.io.TempDir;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.images.builder.Transferable;

/** A real browser, a one-use realm and a packaged HTTPS host. No developer accounts or browser profiles. */
class KeycloakIT {
    static final String IMAGE = "quay.io/keycloak/keycloak@sha256:"
            + "7e66a96e4739239070aeaf72e4c5decf0f7f682cfc725b9f7ea2b336eaba38b3";

    @Test
    @Timeout(300)
    void signsInAndRevokesTheBrowserSession(@TempDir Path directory) throws Exception {
        String secret = UUID.randomUUID().toString();
        String password = UUID.randomUUID().toString();
        String subject = UUID.randomUUID().toString();
        String tlsPassword = UUID.randomUUID().toString();
        var key = directory.resolve("loopback.p12");
        String pin = certificate(key, tlsPassword);
        int https = port();
        String origin = "https://127.0.0.1:" + https;
        int providerPort = port();
        String issuer = "http://127.0.0.1:" + providerPort + "/realms/annper";
        String realm = """
                {"realm":"annper","enabled":true,"sslRequired":"none","clients":[
                 {"clientId":"annper","enabled":true,"publicClient":false,"secret":"%s",
                  "redirectUris":["%s/auth/login"],"attributes":{"pkce.code.challenge.method":"S256"}}],
                 "users":[{"id":"%s","username":"tester","enabled":true,"firstName":"Test","lastName":"User",
                  "email":"tester@example.test","emailVerified":true,
                  "credentials":[{"type":"password","value":"%s","temporary":false}]}]}
                """.formatted(secret, origin, subject, password);
        try (var keycloak = new GenericContainer<>(IMAGE)
                .withCopyToContainer(Transferable.of(realm), "/opt/keycloak/data/import/annper-realm.json")
                .withCommand("start-dev", "--import-realm")
                .withExposedPorts(8080)
                .waitingFor(Wait.forHttp("/realms/annper/.well-known/openid-configuration")
                        .withStartupTimeout(Duration.ofSeconds(180)));
                var db = new PlatformDatabase()) {
            keycloak.setPortBindings(List.of("127.0.0.1:" + providerPort + ":8080"));
            keycloak.start();
            var settings = new HashMap<>(db.settings());
            settings.put("QUARKUS_OIDC_TENANT_ENABLED", "true");
            settings.put("QUARKUS_OIDC_AUTH_SERVER_URL", issuer);
            settings.put("QUARKUS_OIDC_CLIENT_ID", "annper");
            settings.put("QUARKUS_OIDC_CREDENTIALS_SECRET", secret);
            settings.put("QUARKUS_OIDC_TOKEN_STATE_MANAGER_ENCRYPTION_SECRET", UUID.randomUUID().toString());
            settings.put("ANNPER_SESSION_ORIGIN", origin);
            settings.put("ANNPER_SESSION_IDLE", "PT5M");
            settings.put("ANNPER_SESSION_ABSOLUTE", "PT30M");
            settings.put("ANNPER_ADMINISTRATORS", subject + ",other");
            settings.put("QUARKUS_HTTP_SSL_PORT", Integer.toString(https));
            settings.put("QUARKUS_HTTP_SSL_CERTIFICATE_KEY_STORE_FILE", key.toString());
            settings.put("QUARKUS_HTTP_SSL_CERTIFICATE_KEY_STORE_PASSWORD", tlsPassword);
            try (var host = new Program("host", directory, settings); var playwright = Playwright.create()) {
                host.awaitLog("Listening on");
                PublicationChecks.publish(db.settings(), subject);
                var options = new BrowserType.LaunchPersistentContextOptions().setHeadless(true)
                        .setArgs(List.of("--ignore-certificate-errors-spki-list=" + pin));
                String chrome = System.getenv("ANNPER_BROWSER");
                if (chrome == null) options.setChannel("chrome");
                else options.setExecutablePath(Path.of(chrome));
                try (var browser = playwright.chromium().launchPersistentContext(directory.resolve("profile"), options)) {
                    var page = browser.pages().getFirst();
                    page.navigate(origin + "/auth/login");
                    assertTrue(page.url().startsWith(issuer + "/protocol/openid-connect/auth?"));
                    page.locator("#username").fill("tester");
                    page.locator("#password").fill(password);
                    page.locator("#kc-login").click();
                    page.waitForURL(origin + "/workspace/");
                    var cookie = browser.cookies(origin).stream().filter(c -> c.name.equals("q_session"))
                            .findFirst().orElseThrow();
                    assertTrue(cookie.secure && cookie.httpOnly);
                    assertFalse(page.evaluate("document.cookie").toString().contains("q_session"));
                    assertEquals(subject, page.evaluate("async () => (await (await fetch('/api/v1/session')).json()).subject"));
                    checkActivity(page, db, origin + "/api/v1/session");
                    var studio = page.navigate(origin + "/studio/");
                    assertEquals("max-age=31536000", studio.headers().get("strict-transport-security"));
                    checkActivity(page, db, origin + "/api/v1/studio");
                    assertEquals(403, page.evaluate("""
                            async () => (await fetch('/auth/logout', {
                              method:'POST', headers:{'X-Annper-CSRF':'logout'}})).status
                            """));
                    // Exercise the imported client with its dependencies inside the no-referrer shell.
                    page.evaluate("async () => {" + logoutBundle() + "\nawait client.signOut() }");
                    assertEquals(401, page.evaluate("async () => (await fetch('/api/v1/session')).status"));
                    assertEquals("0", db.query("select count(*) from web_session"));
                    for (var value : List.of(password, secret, cookie.value, tlsPassword)) {
                        assertFalse(host.output().contains(value));
                    }
                }
            }
        }
    }

    private static void checkActivity(Page page, PlatformDatabase db, String endpoint) throws Exception {
        page.locator(".workbench h2").first().waitFor();
        String deadline = "select expires_at from web_session";
        db.query("update web_session set expires_at = now() + interval '2 minutes'");
        String before = db.query(deadline);
        Runnable focus = () -> page.evaluate("window.dispatchEvent(new Event('focus'))");
        page.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Tab'}))");
        assertEquals(200, page.waitForResponse(endpoint, focus).status());
        assertEquals(before, db.query(deadline));
        page.keyboard().press("Tab");
        assertEquals(200, page.waitForResponse(endpoint, focus).status());
        assertEquals("t", db.query("select expires_at > now() + interval '4 minutes' from web_session"));
        String renewed = db.query(deadline);
        assertEquals(200, page.waitForResponse(endpoint, focus).status());
        assertEquals(renewed, db.query(deadline));
    }

    private static String logoutBundle() throws Exception {
        Path ui = Path.of("../../ui").toAbsolutePath().normalize();
        Path node = ui.resolve("target/frontend/node").resolve(java.io.File.separatorChar == '\\' ? "node.exe" : "node");
        var build = new ProcessBuilder(node.toString(), "--input-type=module", "-e", """
                import { build } from 'vite'
                const [result] = await build({ configFile: false, logLevel: 'silent', build: {
                  write: false, lib: { entry: 'client/signOut.ts', formats: ['iife'], name: 'client' }
                }})
                process.stdout.write(result.output[0].code)
                """).directory(ui.toFile()).redirectError(ProcessBuilder.Redirect.INHERIT).start();
        String bundle = new String(build.getInputStream().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        assertEquals(0, build.waitFor(), "Build the sign-out client with Vite");
        return bundle;
    }

    static int port() throws Exception {
        try (var socket = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
            return socket.getLocalPort();
        }
    }

    static String certificate(Path file, String password) throws Exception {
        var command = new ProcessBuilder(Path.of(System.getProperty("java.home"), "bin", "keytool").toString(),
                "-genkeypair", "-alias", "host", "-keyalg", "EC", "-validity", "1", "-dname", "CN=loopback",
                "-ext", "SAN=ip:127.0.0.1", "-storetype", "PKCS12", "-keystore", file.toString(),
                "-storepass:env", "TEST_KEY_PASSWORD");
        command.environment().put("TEST_KEY_PASSWORD", password);
        assertEquals(0, command.start().waitFor());
        var store = KeyStore.getInstance(file.toFile(), password.toCharArray());
        var publicKey = store.getCertificate("host").getPublicKey();
        return Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(publicKey.getEncoded()));
    }
}
