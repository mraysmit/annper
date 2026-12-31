package dev.mars.annper.architecture;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import javax.tools.ToolProvider;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Compiles small classes that break the rules and checks that each one is reported. */
class ModuleRulesTest {

    @TempDir
    Path directory;

    private final List<String> sources = new ArrayList<>();

    @Test
    void acceptsAllowedUses() throws IOException {
        add("dev.mars.annper.audit", "Entry", "public class Entry {}");
        add("dev.mars.annper.changes", "Good", "class Good { java.math.BigDecimal amount; dev.mars.annper.audit.Entry entry; }");
        add("dev.mars.annper.adapter.provider.postgres", "Good", "class Good { java.sql.Connection connection; }");
        assertEquals(List.of(), violations());
    }

    @Test
    void rejectsSqlInCore() throws IOException {
        add("dev.mars.annper.query", "Bad", "class Bad { java.sql.Connection connection; }");
        assertEquals(List.of("query must not use java.sql.Connection (in dev.mars.annper.query.Bad)"), violations());
    }

    @Test
    void rejectsAFrameworkAnnotationInCore() throws IOException {
        add("jakarta.inject", "Singleton",
                "@java.lang.annotation.Retention(java.lang.annotation.RetentionPolicy.RUNTIME) public @interface Singleton {}");
        add("dev.mars.annper.jobs", "Bad", "@jakarta.inject.Singleton class Bad {}");
        assertEquals(List.of("jobs must not use jakarta.inject.Singleton (in dev.mars.annper.jobs.Bad)"), violations());
    }

    @Test
    void rejectsACoreModuleThatIsNotListed() throws IOException {
        add("dev.mars.annper.changes", "Save", "public class Save {}");
        add("dev.mars.annper.query", "Bad", "class Bad { void run() { new dev.mars.annper.changes.Save(); } }");
        assertEquals(List.of("query must not use dev.mars.annper.changes.Save (in dev.mars.annper.query.Bad)"), violations());
    }

    @Test
    void rejectsAnAdapterThatUsesTheOtherAdapter() throws IOException {
        add("dev.mars.annper.adapter.store.postgres", "Store", "public class Store {}");
        add("dev.mars.annper.adapter.provider.postgres", "Bad", "class Bad extends dev.mars.annper.adapter.store.postgres.Store {}");
        assertEquals(List.of("adapter.provider.postgres must not use dev.mars.annper.adapter.store.postgres.Store"
                + " (in dev.mars.annper.adapter.provider.postgres.Bad)"), violations());
    }

    @Test
    void rejectsApiCallsToAnAdapterEvenInTheHost() throws IOException {
        add("dev.mars.annper.adapter.store.postgres", "Store", "public class Store {}");
        add("dev.mars.annper.api", "Bad", "class Bad { dev.mars.annper.adapter.store.postgres.Store store; }");
        assertEquals(List.of("api must not use dev.mars.annper.adapter.store.postgres.Store"
                + " (in dev.mars.annper.api.Bad)"), violations());
    }

    @Test
    void rejectsDatabaseCodeInSharedStoreTests() throws IOException {
        add("dev.mars.annper.adapter.store.conformance", "Bad", "class Bad { java.sql.Connection connection; }");
        assertEquals(List.of("adapter.store.conformance must not use java.sql.Connection"
                + " (in dev.mars.annper.adapter.store.conformance.Bad)"), violations());
    }

    @Test
    void rejectsSqlInTheApi() throws IOException {
        add("dev.mars.annper.api.orders", "Bad", "class Bad { javax.sql.DataSource database; }");
        assertEquals(List.of("api must not use javax.sql.DataSource (in dev.mars.annper.api.orders.Bad)"), violations());
    }

    @Test
    void rejectsDatabaseAndApiDependenciesInSharedCompiler() throws IOException {
        add("dev.mars.annper.api", "Orders", "public class Orders {}");
        add("dev.mars.annper.definition", "Bad",
                "class Bad { java.sql.Connection database; dev.mars.annper.api.Orders resource; }");
        assertEquals(List.of("definition must not use dev.mars.annper.api.Orders (in dev.mars.annper.definition.Bad)",
                "definition must not use java.sql.Connection (in dev.mars.annper.definition.Bad)"), violations());
    }

    @Test
    void rejectsTheApiInTheWorker() throws IOException {
        add("dev.mars.annper.api", "Orders", "public class Orders {}");
        add("dev.mars.annper.worker", "Bad", "class Bad { dev.mars.annper.api.Orders orders; }");
        assertEquals(List.of("worker must not use dev.mars.annper.api.Orders (in dev.mars.annper.worker.Bad)"), violations());
    }

    @Test
    void rejectsCodeOutsideEveryModule() throws IOException {
        add("dev.mars.annper.helpers", "Bad", "class Bad {}");
        assertEquals(List.of("dev.mars.annper.helpers.Bad is not in a known module"), violations());
    }

    private void add(String packageName, String className, String code) throws IOException {
        var file = directory.resolve("source").resolve(packageName.replace('.', '/')).resolve(className + ".java");
        Files.createDirectories(file.getParent());
        Files.writeString(file, "package " + packageName + ";\n" + code);
        sources.add(file.toString());
    }

    private List<String> violations() {
        var classes = directory.resolve("classes");
        var arguments = new ArrayList<>(List.of("-d", classes.toString()));
        arguments.addAll(sources);
        assertEquals(0, ToolProvider.getSystemJavaCompiler().run(null, null, null, arguments.toArray(String[]::new)));

        var uses = ModuleRules.classesUsedIn(List.of(classes));
        // Stand-ins for library classes are not annper code, so nothing checks what they use.
        uses.keySet().removeIf(name -> !name.startsWith("dev.mars.annper."));
        return ModuleRules.violations(uses);
    }
}
