package dev.mars.annper.acceptance;

import static dev.mars.annper.acceptance.PlatformDatabase.with;
import static dev.mars.annper.acceptance.PlatformDatabase.without;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Checks that a program with a wrong setting stops at once, says which setting is wrong and does no work. */
class SettingsIT {

    private static final String ENGINE = "ANNPER_STORE_ENGINE";
    /** Nothing listens on port 1. A program that tried to connect would report that instead of the wrong setting. */
    private static final Map<String, String> UNREACHABLE = PlatformDatabase.settings(1);

    @TempDir
    Path directory;

    @ParameterizedTest
    @ValueSource(strings = {"host", "worker"})
    void everyMissingSettingIsNamed(String module) throws Exception {
        assertStops(module, Map.of(), "annper.store.engine is required", "annper.store.url is required",
                "annper.store.username is required", "annper.store.password is required");
    }

    @ParameterizedTest
    @ValueSource(strings = {"host", "worker"})
    void anUnknownDatabaseEngineStopsTheProgram(String module) throws Exception {
        assertStops(module, with(UNREACHABLE, ENGINE, "oracle"), "annper.store.engine", "\"oracle\"", "allowed values: postgresql");
    }

    @ParameterizedTest
    @ValueSource(strings = {"host", "worker"})
    void aDatabaseThatCannotBeReachedStopsTheProgram(String module) throws Exception {
        assertStops(module, UNREACHABLE, "Connection to 127.0.0.1:1 refused");
    }

    @Test
    void aMisspelledSettingInTheFileStopsTheProgram() throws Exception {
        Program.writeDefaults(directory, "annper.store.pasword=x");
        assertStops("worker", UNREACHABLE, "annper.store.pasword");
    }

    @Test
    void theFileIsUsedWhenNothingElseSuppliesTheSetting() throws Exception {
        Program.writeDefaults(directory, "annper.store.engine=postgresql");
        assertStarts(without(PlatformDatabase.shared().settings(), ENGINE));
    }

    @Test
    void anInvalidEnvironmentVariableIsNotReplacedByTheFile() throws Exception {
        Program.writeDefaults(directory, "annper.store.engine=postgresql");
        assertStops("worker", with(UNREACHABLE, ENGINE, "from-environment"), "\"from-environment\"");
    }

    @Test
    void anEmptyEnvironmentVariableIsNotReplacedByTheFile() throws Exception {
        Program.writeDefaults(directory, "annper.store.engine=postgresql");
        assertStops("worker", with(UNREACHABLE, ENGINE, ""), "annper.store.engine is defined as the empty String");
    }

    @Test
    void aDeploymentOverrideWinsOverTheEnvironmentAndTheFile() throws Exception {
        Program.writeDefaults(directory, "annper.store.engine=from-file");
        assertStarts(with(PlatformDatabase.shared().settings(), ENGINE, "from-environment"), "-Dannper.store.engine=postgresql");
    }

    private void assertStarts(Map<String, String> environment, String... options) throws Exception {
        try (var program = new Program("worker", directory, environment, options)) {
            program.awaitLog("Platform database engine: POSTGRESQL");
        }
    }

    private void assertStops(String module, Map<String, String> environment, String... explanation) throws Exception {
        try (var program = new Program(module, directory, environment)) {
            assertEquals(1, program.awaitExit());
            for (var part : explanation) assertTrue(program.output().contains(part), program.output());
            assertFalse(program.output().contains("Listening on"), program.output());
            assertFalse(program.output().contains(PlatformDatabase.PASSWORD), program.output());
        }
    }
}
