package dev.mars.annper.architecture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.TreeSet;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/** Checks the real server modules. {@link ModuleRulesTest} proves that these checks can fail. */
class ServerArchitectureTest {

    private static final Path SERVER = Path.of("..").toAbsolutePath().normalize();

    @Test
    void everyServerModuleHasARule() throws IOException {
        try (var files = Files.find(SERVER, 5, (path, _) -> path.endsWith(Path.of("src", "main", "java")))) {
            var modules = files
                    .map(sources -> SERVER.relativize(sources.getParent().getParent().getParent()).toString().replace('\\', '/'))
                    .collect(Collectors.toCollection(TreeSet::new));
            var ruled = ModuleRules.RULES.values().stream().map(ModuleRules.Rule::directory)
                    .collect(Collectors.toCollection(TreeSet::new));
            assertEquals(ruled, modules);
        }
    }

    @Test
    void packagesBelongToTheirModuleAndUseOnlyAllowedDependencies() {
        var checked = new TreeSet<String>();
        var modules = ModuleRules.RULES.values().stream().map(ModuleRules.Rule::directory).distinct().toList();
        for (var module : modules) {
            var target = SERVER.resolve(module).resolve("target");
            var uses = ModuleRules.classesUsedIn(List.of(target.resolve("classes")));
            if (module.equals("adapters")) {
                // Only the shared conformance suite must stay independent of the database engine.
                var suite = target.resolve("test-classes/dev/mars/annper/adapter/store/conformance");
                uses.putAll(ModuleRules.classesUsedIn(List.of(suite)));
            }
            for (var name : uses.keySet()) {
                var area = ModuleRules.moduleOf(name);
                assertNotNull(area, name);
                assertEquals(module, ModuleRules.RULES.get(area).directory(), name);
                checked.add(area);
            }
            assertEquals(List.of(), ModuleRules.violations(uses));
        }
        assertEquals(ModuleRules.RULES.keySet(), checked);
    }
}
