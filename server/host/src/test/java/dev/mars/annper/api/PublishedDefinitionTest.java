package dev.mars.annper.api;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dev.mars.annper.definition.ApplicationCatalogue;
import dev.mars.annper.definition.OperationsHub;
import dev.mars.annper.definition.PolicyDraft;
import dev.mars.annper.release.ProviderCatalogue;
import dev.mars.annper.values.SubjectId;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.HashSet;
import org.junit.jupiter.api.Test;

class PublishedDefinitionTest {
    private final ApplicationCatalogue catalogue = new OperationsHub().catalogue();
    private final String valid = Files.readString(Path.of("src/test/resources/published-ops.json"));

    PublishedDefinitionTest() throws IOException {}

    @Test
    void canonicalizesOnlyUnorderedMetadataAndPreservesSecurityChanges() {
        var compiled = PolicyDraft.compileBundle(catalogue, valid);
        var equivalent = valid.strip().replace("\r", "").replace("\n", "")
                .replace("\"Edit\":true,\"Refresh\":true", "\"Refresh\":true, \"Edit\":true")
                .replaceAll("(\\{\"subject\":\"east\".*?\\]\\}),\\s*(\\{\"subject\":\"other\".*?\\]\\})", "$2,$1");
        assertTrue(equivalent.indexOf("\"other\"") < equivalent.indexOf("\"east\""));
        assertEquals(compiled, PolicyDraft.compileBundle(catalogue, equivalent));
        assertEquals(compiled, PolicyDraft.compileBundle(catalogue, compiled.content()));
        assertNotEquals(compiled.digest(), PolicyDraft.compileBundle(catalogue,
                valid.replace("\"east\",\"active\":true", "\"east\",\"active\":false")).digest());
    }

    static ApplicationCatalogue withoutReceipt(ApplicationCatalogue catalogue) {
        var provider = catalogue.provider();
        var capabilities = new HashMap<>(provider.capabilities());
        var orders = new HashSet<>(capabilities.get("orders"));
        orders.remove(ProviderCatalogue.Capability.RECEIPT);
        capabilities.put("orders", orders);
        return new ApplicationCatalogue(catalogue.version(), catalogue.locale(),
                new ProviderCatalogue(provider.application(), provider.connection(), true,
                        provider.datasets(), capabilities), catalogue.screens(), catalogue.business());
    }

    @Test
    void rejectsUnsupportedOperationsBeforeCreatingAnyVersion() {
        var failure = assertThrows(IllegalArgumentException.class,
                () -> PolicyDraft.compileBundle(withoutReceipt(catalogue), valid));
        assertTrue(failure.getMessage().startsWith("/datasets/orders/target:"));
        assertTrue(failure.getMessage().contains("RECEIPT"));
    }

    @Test
    void checksOwnerConnectionAndSupportedVersions() {
        var provider = catalogue.provider();
        var inactive = new ProviderCatalogue(provider.application(), provider.connection(), false,
                provider.datasets(), provider.capabilities());
        assertThrows(IllegalArgumentException.class,
                () -> inactive.validate(provider.application(), provider.connection(), provider.datasets()));
        reject("ops-db", "private", "/connection");
        reject("\"application\": \"ops\"", "\"application\": \"other\"", "/connection");
        reject("ops-b3.1", "private", "/catalogue");
        reject("\"providerVersion\": \"1.0.0\"", "\"providerVersion\": \"2.0.0\"", "/providerVersion");
        reject("\"connection\"", "\"private\":123,\"connection\"", "/");
    }

    @Test
    void validatesReadSourcesAndExplicitWriteMappings() {
        var policy = PolicyDraft.compileDefinition(catalogue, valid);
        var east = new SubjectId("east");
        assertTrue(policy.allowsDisplayOption(policy.application(), east, "orders", "Refresh"));
        assertFalse(policy.allowsDisplayOption(policy.application(), east, "orders", "Edit"));
        reject("\"products\":", "\"private\":", "/datasets");
        reject("\"procedure\"", "\"view\"", "/datasets/customers");
        reject("\"procedure\"", "\"view\":\"private\",\"procedure\"", "/datasets/customers");
        reject("orders-view", "select * from private", "/datasets/orders");
        reject("orders-table", "customers-table", "/datasets/orders/target");
        reject("\"products-view\",\"target\":null", "\"products-view\",\"target\":\"orders-table\"", "/datasets/products/target");
        reject("\"employees-view\",\"target\":null", "\"employees-view\"", "/datasets/employees/target");
        reject("\"orders-table\",\"key\":\"id\"", "\"orders-table\",\"key\":\"private\"", "/datasets/orders/key");
        reject("\"version\":\"version\"", "\"version\":\"private\"", "/datasets/customers/version");
    }

    @Test
    void rejectsOutOfScopeScreensAndCommands() {
        reject("\"id\":\"customers\"", "\"id\":\"employees\"", "/policy/screens/1/id");
        reject("\"Edit\":true", "\"private\":true", "/policy/screens/0/options");
    }

    private void reject(String from, String to, String path) {
        String altered = valid.replace(from, to);
        assertNotEquals(valid, altered);
        var failure = assertThrows(IllegalArgumentException.class, () -> PolicyDraft.compileDefinition(catalogue, altered));
        assertTrue(failure.getMessage().startsWith(path + ":"), failure::getMessage);
        assertFalse(failure.getMessage().contains("private"));
    }
}
