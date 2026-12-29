package dev.mars.annper.api;

import static dev.mars.annper.access.BusinessPolicy.Command.DELETE;
import static dev.mars.annper.access.BusinessPolicy.Command.INSERT;
import static dev.mars.annper.access.BusinessPolicy.Command.UPDATE;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import dev.mars.annper.access.ApplicationPolicy.Membership;
import dev.mars.annper.host.OperationsHub;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

class BusinessAccessTest {
    private final ApplicationCatalogue catalogue = new OperationsHub().catalogue();
    private final Map<String, Set<String>> all = Map.of("orders", Set.of("Edit", "Save", "New", "Delete"),
            "customers", Set.of("Save", "New", "Delete"));
    private final Membership reader = new Membership(false, all, Set.of("reader"));
    private final Membership editor = new Membership(false, all, Set.of("editor"));

    @Test
    void scopesBeforeProjectionAndNeverForwardsProviderExtras() {
        var policy = catalogue.business();
        var scope = policy.read(reader, "EU", "customers", Set.of("id", "name"), Set.of("segment"));
        assertEquals("EU", scope.region());
        var visible = Map.of("id", "C41", "name", "Test");
        assertEquals(visible, scope.project(Map.of("id", "C41", "name", "Test", "region", "EU",
                "creditLimit", "6000.00", "private", "hidden")));
        assertThrows(SecurityException.class, () -> scope.project(Map.of("region", "UK", "id", "C42", "name", "Test")));
        assertThrows(SecurityException.class, () -> scope.project(Map.of("name", "Test", "id", "C41")));
        assertThrows(SecurityException.class, () -> policy.read(reader, null, "orders", Set.of("id"), Set.of()));
        assertThrows(SecurityException.class, () -> policy.read(reader, "US", "orders", Set.of("id"), Set.of()));
        assertThrows(SecurityException.class, () -> policy.read(reader, "EU", "reports", Set.of("id"), Set.of()));
    }

    @Test
    void blocksHiddenColumnsAsResultsAndAsIndirectQueryInputs() {
        var policy = catalogue.business();
        for (var field : Set.of("creditLimit", "credit_limit", "unknown")) {
            assertThrows(SecurityException.class, () -> policy.read(reader, "UK", "customers", Set.of(field), Set.of()));
            assertThrows(SecurityException.class, () -> policy.read(reader, "UK", "customers", Set.of("id"), Set.of(field)));
        }
        assertEquals(Set.of("creditLimit"), policy.read(editor, "EU", "customers", Set.of("creditLimit"), Set.of()).fields());
        var mixed = new Membership(false, all, Set.of("editor", "reader"));
        assertThrows(SecurityException.class, () -> policy.read(mixed, "EU", "customers", Set.of("creditLimit"), Set.of()));
    }

    @Test
    void requiresBothBusinessRightsAndEnabledCommands() {
        var policy = catalogue.business();
        var restricted = new Membership(false, Map.of("orders", Set.of("Edit")), Set.of("editor"));
        var amount = Set.of("amount");
        policy.checkChange(editor, "EU", "orders", INSERT, amount);
        policy.checkChange(editor, "EU", "orders", UPDATE, amount);
        policy.checkChange(editor, "EU", "customers", DELETE, Set.of());
        assertThrows(SecurityException.class, () -> policy.checkChange(restricted, "EU", "orders", UPDATE, amount));
        assertThrows(SecurityException.class, () -> policy.checkChange(reader, "EU", "orders", UPDATE, amount));
        assertThrows(SecurityException.class, () -> policy.checkChange(reader, "EU", "customers", DELETE, Set.of()));
        for (var field : Set.of("id", "version", "region", "updatedAt", "unknown")) {
            assertThrows(SecurityException.class, () -> policy.checkChange(editor, "EU", "orders", UPDATE, Set.of(field)));
        }
        for (var lookup : Set.of("products", "employees")) {
            assertThrows(SecurityException.class, () -> policy.checkChange(editor, "EU", lookup, INSERT, Set.of("name")));
        }
    }
}
