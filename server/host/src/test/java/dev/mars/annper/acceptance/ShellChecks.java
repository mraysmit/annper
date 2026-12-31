package dev.mars.annper.acceptance;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.microsoft.playwright.BrowserType;
import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.Playwright;
import com.microsoft.playwright.options.AriaRole;
import com.microsoft.playwright.options.ForcedColors;
import com.microsoft.playwright.options.ReducedMotion;
import com.microsoft.playwright.options.SelectOption;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;

/** Exercises the actual Vite bundles over HTTP. All Chrome preferences belong to a disposable profile. */
final class ShellChecks {
    private static final Path AXE = Path.of("../../ui/node_modules/axe-core/axe.min.js");
    private static final Path SHOTS = Path.of("target/shells");

    static void run(String address, Path profile) throws IOException {
        Files.createDirectories(SHOTS);
        try (var playwright = Playwright.create()) {
            var options = new BrowserType.LaunchPersistentContextOptions()
                    .setHeadless(true).setLocale("en-US").setViewportSize(null)
                    .setArgs(List.of("--window-size=1366,900", "--force-device-scale-factor=1"));
            String executable = System.getenv("ANNPER_BROWSER");
            if (executable == null) options.setChannel("chrome");
            else options.setExecutablePath(Path.of(executable));
            try (var browser = playwright.chromium().launchPersistentContext(profile, options)) {
                var page = browser.pages().getFirst();
                page.setDefaultTimeout(10000);
                var errors = new ArrayList<String>();
                page.onPageError(errors::add);
                for (int scale : List.of(1, 2)) {
                    if (scale == 2) {
                        var settings = browser.newPage();
                        settings.navigate("chrome://settings/appearance");
                        settings.locator("#zoomLevel").selectOption(new SelectOption().setLabel("200%"));
                        settings.close();
                        page.bringToFront();
                    }
                    for (String name : List.of("Workspace", "Studio")) {
                        String path = name.toLowerCase(Locale.ROOT);
                        assertEquals(200, page.navigate(address + "/" + path + "/").status());
                        page.waitForFunction("scale => devicePixelRatio === scale", scale);
                        assertThat(page.getByRole(AriaRole.MAIN)).isVisible();
                        check(page, name, scale);
                        assertEquals(List.of(), errors, name);
                    }
                }
            }
        }
    }

    private static void check(Page page, String name, int scale) throws IOException {
        var keys = page.keyboard();
        var nav = page.getByRole(AriaRole.NAVIGATION);
        var apps = nav.getByRole(AriaRole.LINK);
        var help = nav.getByRole(AriaRole.BUTTON);
        var find = page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Find anything"));
        var dialog = page.getByRole(AriaRole.DIALOG);
        var search = page.getByRole(AriaRole.SEARCHBOX);
        assertThat(page).hasTitle("annper · " + name);
        assertThat(nav).hasCSS("width", scale == 1 ? "190px" : "68px");
        assertThat(nav).hasCSS("background-color", "rgb(17, 34, 59)");
        assertThat(apps).hasAccessibleName("Applications");
        assertThat(apps).hasAttribute("aria-current", "page");
        assertThat(help).hasAccessibleName(name + " help");
        assertThat(page.getByRole(AriaRole.HEADING).first()).hasCSS("font-size", "21px");
        assertThat(page.locator(".emptyState")).hasCSS("border-radius", "10px");
        capture(page, name + "-" + scale + "x");
        scan(page);

        keys.press("Tab");
        var skip = page.getByRole(AriaRole.LINK, new Page.GetByRoleOptions().setName("Skip to " + name.toLowerCase(Locale.ROOT)));
        focused(skip);
        keys.press("Enter");
        assertThat(page.getByRole(AriaRole.MAIN)).isFocused();
        keys.press("Shift+Tab");
        focused(find);
        keys.press("Shift+Tab");
        focused(help);
        keys.press("Shift+Tab");
        focused(apps);
        keys.press("Tab");
        keys.press("Enter");
        assertThat(dialog).hasAccessibleName(name + " help");
        assertThat(dialog.getByRole(AriaRole.BUTTON).first()).isFocused();
        scan(page);
        keys.press("Escape");
        focused(help);
        keys.press("Tab");
        keys.press("Enter");
        assertThat(search).isFocused();
        scan(page);
        search.fill("absent");
        assertThat(dialog.getByRole(AriaRole.STATUS)).hasText("No matching pages.");
        keys.press("Tab");
        keys.press("Enter");
        focused(find);

        keys.press("Control+k");
        assertThat(search).hasValue("");
        search.fill("help");
        keys.press("Tab");
        keys.press("Enter");
        assertThat(dialog).hasAccessibleName(name + " help");
        keys.press("Escape");
        focused(find);
        keys.press("Control+k");
        assertThat(search).isFocused();
        keys.press("Tab");
        keys.press("Enter");
        assertThat(page.getByRole(AriaRole.MAIN)).isFocused();

        page.emulateMedia(new Page.EmulateMediaOptions()
                .setForcedColors(ForcedColors.ACTIVE).setReducedMotion(ReducedMotion.REDUCE));
        assertEquals("3px", apps.evaluate("el => getComputedStyle(el, '::before').borderLeftWidth"));
        assertThat(find).hasCSS("transition-duration", "0s");
        page.emulateMedia(new Page.EmulateMediaOptions()
                .setForcedColors(ForcedColors.NONE).setReducedMotion(ReducedMotion.NO_PREFERENCE));
    }

    static void capture(Page page, String name) {
        // Capture the entire device viewport. A CSS pixel clip loses three quarters at 200% zoom.
        var session = page.context().newCDPSession(page);
        try {
            Files.createDirectories(SHOTS);
            String image = session.send("Page.captureScreenshot").get("data").getAsString();
            Files.write(SHOTS.resolve(name + ".png"), Base64.getDecoder().decode(image));
        } catch (IOException failure) {
            throw new java.io.UncheckedIOException(failure);
        } finally {
            session.detach();
        }
    }

    private static void focused(Locator target) {
        assertThat(target).isFocused();
        assertThat(target).isInViewport();
        assertThat(target).hasCSS("outline-color", "rgb(117, 162, 255)");
        assertThat(target).hasCSS("outline-style", "solid");
        assertThat(target).hasCSS("outline-width", "3px");
    }

    static void scan(Page page) {
        if (!Boolean.TRUE.equals(page.evaluate("() => !!window.axe"))) {
            // Run the test library through Playwright. The page's CSP forbids inline script elements.
            try {
                page.evaluate("() => {\n" + Files.readString(AXE) + "\n}");
            } catch (IOException failure) {
                throw new java.io.UncheckedIOException(failure);
            }
        }
        // Wait until controls have finished transitioning from disabled to enabled colours.
        page.waitForFunction("() => document.getAnimations().every(a => !(a instanceof CSSTransition))");
        assertEquals(true, page.evaluate("""
                () => [document.documentElement, ...document.querySelectorAll('dialog[open], main, nav')]
                    .every(el => el.scrollWidth <= el.clientWidth)
                """), "The shell or dialog scrolls horizontally");
        assertEquals(List.of(), page.evaluate("""
                async () => (await axe.run(document)).violations.map(v => ({
                  rule: v.id, nodes: v.nodes.map(n => [n.target, n.failureSummary])
                }))
                """), "Accessibility violations");
    }
}
