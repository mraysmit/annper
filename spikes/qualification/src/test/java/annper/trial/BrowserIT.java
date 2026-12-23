package annper.trial;

import com.microsoft.playwright.*;
import com.microsoft.playwright.options.AriaRole;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;
import static org.junit.jupiter.api.Assertions.*;

class BrowserIT {
    private static final Path EVIDENCE = Path.of("target", "browser");
    private static final String LARGE = "9007199254740993.01";

    @Test
    @Timeout(150)
    void validateOrders(@TempDir Path profile) throws Exception {
        Files.createDirectories(EVIDENCE);
        var log = EVIDENCE.resolve("host.log");
        var host = new ProcessBuilder(Path.of(System.getProperty("java.home"), "bin", "java").toString(),
                "-jar", "target/quarkus-app/quarkus-run.jar")
                .redirectErrorStream(true).redirectOutput(log.toFile()).start();
        try (var playwright = Playwright.create()) {
            var base = address(host, log);
            var options = new BrowserType.LaunchPersistentContextOptions()
                    .setViewportSize(null).setHeadless(true).setLocale("en-US")
                    .setArgs(List.of("--window-size=1366,900", "--force-device-scale-factor=1"));
            String executable = System.getenv("ANNPER_BROWSER");
            if (executable == null) options.setChannel("chrome");
            else options.setExecutablePath(Path.of(executable));
            try (var context = playwright.chromium().launchPersistentContext(profile, options)) {
                var page = context.pages().getFirst();
                page.setDefaultTimeout(10000);
                assertEquals(200, page.request().get(base + "/q/health/ready").status());
                assertEquals(200, page.navigate(base + "/").status());
                System.out.println(page.evaluate("navigator.userAgent"));
                keyboard(page);
                race(page);
                var studio = context.newPage();
                assertEquals(200, studio.navigate(base + "/studio.html").status());
                assertThat(studio.getByLabel("Amount")).hasValue("75.00");
                studio.getByLabel("Order date").fill("2027-02-29");
                studio.getByRole(AriaRole.BUTTON).click();
                assertThat(studio.getByLabel("Order date")).isFocused();
                assertThat(studio.getByLabel("Order date")).hasAttribute("aria-invalid", "true");
                studio.setViewportSize(390, 740);
                inspect(studio, "studio-error");
                studio.keyboard().press("Control+a");
                studio.keyboard().type("2028-02-29");
                studio.keyboard().press("Enter");
                assertThat(studio.getByRole(AriaRole.STATUS)).containsText("75.00");
                inspect(studio, "studio-compact");
                assertThat(page.getByRole(AriaRole.TABPANEL).getByLabel("Amount")).hasValue("11.2");
                zoom(context, page);
            }
        } finally {
            host.destroyForcibly();
            assertTrue(host.waitFor(10, TimeUnit.SECONDS), "JVM did not exit");
        }
    }

    private static String address(Process host, Path log) throws Exception {
        var pattern = Pattern.compile("Listening on: (http://127[.]0[.]0[.]1:[0-9]+)");
        var deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(40);
        while (host.isAlive() && System.nanoTime() < deadline) {
            var match = pattern.matcher(Files.readString(log));
            if (match.find()) return match.group(1);
            Thread.sleep(100);
        }
        throw new IOException("Java startup failed. See " + log);
    }

    private static void keyboard(Page page) {
        var keys = page.keyboard();
        var amount = page.getByRole(AriaRole.TABPANEL).getByLabel("Amount");
        var date = page.getByRole(AriaRole.TABPANEL).getByLabel("Order date");
        keys.press("Tab");
        assertThat(page.getByText("Workspace", new Page.GetByTextOptions().setExact(true))).isFocused();
        keys.press("Tab");
        assertThat(page.getByText("Studio", new Page.GetByTextOptions().setExact(true))).isFocused();
        keys.press("Tab");
        assertThat(page.getByText("Order A")).isFocused();
        keys.press("Tab");
        assertThat(amount).isFocused();
        keys.press("Control+a");
        keys.type("1.234");
        keys.press("Tab");
        assertThat(date).isFocused();
        keys.press("Tab");
        assertThat(page.getByRole(AriaRole.BUTTON)).isFocused();
        keys.press("Enter");
        assertThat(amount).isFocused();
        assertThat(amount).hasAttribute("aria-invalid", "true");
        assertThat(amount).hasAccessibleDescription(Pattern.compile("Enter a non-negative amount.*"));
        inspect(page, "workspace-error");
        keys.press("Control+a");
        keys.type(LARGE);
        keys.press("Enter");
        var result = page.getByRole(AriaRole.STATUS);
        assertThat(result).containsText(LARGE);
        assertThat(result).containsText("2028-02-29");
        assertThat(amount).isFocused();
        inspect(page, "workspace-valid");
    }

    private static void race(Page page) {
        // Hold a real JVM response until the other tab completes its round trip.
        var amount = page.getByRole(AriaRole.TABPANEL).getByLabel("Amount");
        amount.fill("11.2");
        page.route("**/api/v1/trial/order-values", route -> {
            var response = route.fetch();
            assertEquals(200, response.status());
            amount.press("Shift+Tab");
            page.keyboard().press("ArrowRight");
            assertThat(page.getByText("Order B")).isFocused();
            amount.fill("22.30");
            amount.press("Enter");
            assertThat(page.getByRole(AriaRole.STATUS)).containsText("22.30");
            route.fulfill(new Route.FulfillOptions().setResponse(response));
        }, new Page.RouteOptions().setTimes(1));
        amount.press("Enter");
        assertThat(page.getByRole(AriaRole.STATUS,
                new Page.GetByRoleOptions().setIncludeHidden(true)).first()).containsText("11.20");
        assertThat(amount).hasValue("22.30");
        assertThat(amount).isFocused();
        assertThat(page.getByRole(AriaRole.STATUS)).containsText("22.30");
        amount.press("Shift+Tab");
        page.keyboard().press("ArrowLeft");
        assertThat(amount).hasValue("11.2");
        assertThat(page.getByRole(AriaRole.STATUS)).containsText("11.20");
    }

    private static void zoom(BrowserContext context, Page page) throws IOException {
        // Only change the disposable profile. Check actual browser zoom, not a CSS transform.
        var settings = context.newPage();
        settings.navigate("chrome://settings/appearance");
        var zoom = settings.locator("select#zoomLevel");
        zoom.selectOption(new com.microsoft.playwright.options.SelectOption().setLabel("200%"));
        settings.close();
        page.bringToFront();
        page.waitForFunction("window.devicePixelRatio === 2");
        System.out.println(page.evaluate("({width: innerWidth, height: innerHeight, scale: devicePixelRatio})"));
        page.getByRole(AriaRole.TABPANEL).getByLabel("Amount").fill(LARGE);
        page.getByRole(AriaRole.TABPANEL).getByLabel("Amount").press("Enter");
        assertThat(page.getByRole(AriaRole.STATUS)).containsText(LARGE);
        page.getByRole(AriaRole.BUTTON).scrollIntoViewIfNeeded();
        assertThat(page.getByRole(AriaRole.BUTTON)).isInViewport();
        assertThat(page.getByRole(AriaRole.STATUS)).isInViewport();
        captureZoom(page, "workspace-zoom");
        page.getByText("Studio", new Page.GetByTextOptions().setExact(true)).click();
        assertThat(page.getByRole(AriaRole.HEADING, new Page.GetByRoleOptions().setName("Order preview"))).isVisible();
        page.getByRole(AriaRole.BUTTON).click();
        assertThat(page.getByRole(AriaRole.STATUS)).containsText("75.00");
        captureZoom(page, "studio-zoom");
    }

    private static void captureZoom(Page page, String name) throws IOException {
        // At native zoom a CSS-pixel screenshot clip crops the device viewport.
        var session = page.context().newCDPSession(page);
        try {
            var png = session.send("Page.captureScreenshot").get("data").getAsString();
            Files.write(EVIDENCE.resolve(name + ".png"), Base64.getDecoder().decode(png));
        } finally {
            session.detach();
        }
        audit(page, name);
    }

    private static void inspect(Page page, String name) {
        page.screenshot(new Page.ScreenshotOptions().setFullPage(true).setPath(EVIDENCE.resolve(name + ".png")));
        audit(page, name);
    }

    private static void audit(Page page, String name) {
        assertEquals(true, page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name);
        if (Boolean.FALSE.equals(page.evaluate("typeof axe === 'object'"))) {
            page.addScriptTag(new Page.AddScriptTagOptions().setPath(Path.of("node_modules/axe-core/axe.min.js")));
        }
        var violations = page.evaluate("""
                async () => (await axe.run()).violations.map(v => [v.id, v.nodes.map(n => n.target)])
                """);
        assertEquals(List.of(), violations, name);
    }
}
