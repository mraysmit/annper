package dev.mars.annper.acceptance;

import static dev.mars.annper.acceptance.PlatformDatabase.with;
import static dev.mars.annper.acceptance.PlatformDatabase.without;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Checks that a program with a wrong setting stops at once, says which setting is wrong and does no work. */
class SettingsIT {

    private static final String ENGINE = "ANNPER_STORE_ENGINE";
    private static final String PLATFORM = "ANNPER_STORE_URL";
    private static final String BUSINESS = "ANNPER_BUSINESS_URL";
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
    void remoteDatabaseConfigurationRequiresHostnameAndCertificateVerification() throws Exception {
        var remote = "jdbc:postgresql://db.example.invalid:5432/business";
        assertStops("worker", with(UNREACHABLE, PLATFORM, remote), "Remote PostgreSQL requires sslmode=verify-full");
        assertStops("host", with(UNREACHABLE, BUSINESS, remote), "Remote PostgreSQL requires sslmode=verify-full");
        assertStops("worker", with(UNREACHABLE, "QUARKUS_DATASOURCE_JDBC_URL", remote + "?sslmode=require"),
                "Invalid PostgreSQL URL");
        assertStops("worker", with(UNREACHABLE, "QUARKUS_FLYWAY_JDBC_URL", remote),
                "Remote PostgreSQL requires sslmode=verify-full");
        assertStops("host", with(UNREACHABLE, BUSINESS, remote + "?sslmode=verify-full&sslmode=disable"),
                "Invalid PostgreSQL URL");
    }

    @Test
    void aWorkerRefusesHostCredentialsAndTheHostRefusesWorkerCredentials() throws Exception {
        var settings = with(PlatformDatabase.shared().settings(), BUSINESS, "jdbc:postgresql://127.0.0.1:1/business");
        assertStops("worker", with(settings, "ANNPER_BUSINESS_EDITOR", PlatformDatabase.PASSWORD),
                "Host business credentials are forbidden on the worker");
        assertStops("host", with(settings, "ANNPER_BUSINESS_RECEIPT", PlatformDatabase.PASSWORD),
                "Worker business credentials are forbidden on the host");
        assertStops("worker", settings, "annper.business.receipt is required");
        assertStops("worker", with(settings, BUSINESS, settings.get(PLATFORM).replace("127.0.0.1", "localhost")
                + "?sslmode=verify-full"), "Use an isolated business database");
    }

    @Test
    void bothConnectionsVerifyTheServerBeforeAcceptingBusinessGrants() throws Exception {
        try (var platform = new PlatformDatabase(); var business = new PlatformDatabase()) {
            var settings = new HashMap<>(platform.settings());
            String platformUrl = settings.get(PLATFORM) + "?sslmode=verify-full&sslrootcert=platform.crt";
            settings.put(PLATFORM, platformUrl);
            assertStops("worker", settings, "server does not support SSL");
            secure(platform, "platform");
            secure(business, "business");
            assertStops("worker", with(settings, PLATFORM, platformUrl.replace("127.0.0.1", "localhost")),
                    "could not be verified");
            String secret = UUID.randomUUID().toString();
            settings.put("ANNPER_BUSINESS_RECEIPT", secret);
            business.query("create role eu_editor login; create role eu_reader login; create role uk_reader login;"
                    + " create role ops_worker login password '" + secret + "'");
            business.query(Files.readString(Path.of("../adapters/src/main/resources/db/business/V1__provider_receipts.sql")));
            business.query(Files.readString(Path.of("../adapters/src/test/resources/provider/operations_hub.sql")));
            String businessUrl = business.settings().get(PLATFORM) + "?sslmode=verify-full&sslrootcert=business.crt";
            settings.put(BUSINESS, businessUrl);
            assertStops("worker", with(settings, BUSINESS, businessUrl.replace("business.crt", "platform.crt")),
                    "SSLHandshakeException");
            assertStarts(settings);
            business.query("grant insert on annper_evidence.receipt to ops_worker");
            assertStops("worker", settings, "Incompatible business grants for ops_worker");
        }
    }

    private void secure(PlatformDatabase database, String name) throws Exception {
        var file = directory.resolve(name + ".p12");
        String password = UUID.randomUUID().toString();
        KeycloakIT.certificate(file, password);
        var store = KeyStore.getInstance(file.toFile(), password.toCharArray());
        var certificate = pem("CERTIFICATE", store.getCertificate("host").getEncoded());
        Files.writeString(directory.resolve(name + ".crt"), certificate);
        database.enableTls(certificate, pem("PRIVATE KEY", store.getKey("host", password.toCharArray()).getEncoded()));
    }

    private static String pem(String type, byte[] data) {
        return "-----BEGIN " + type + "-----\n" + Base64.getMimeEncoder(64, new byte[]{'\n'}).encodeToString(data)
                + "\n-----END " + type + "-----\n";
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
            if (environment.containsKey("ANNPER_BUSINESS_RECEIPT"))
                assertFalse(program.output().contains(environment.get("ANNPER_BUSINESS_RECEIPT")));
        }
    }
}
