package dev.mars.annper.release;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dev.mars.annper.access.ApplicationPolicy;
import dev.mars.annper.release.PolicyCompiler.Grants;
import dev.mars.annper.release.PolicyCompiler.Reference;
import dev.mars.annper.release.PolicyCompiler.Role;
import dev.mars.annper.release.PolicyCompiler.Screen;
import dev.mars.annper.release.PolicyCompiler.User;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.SubjectId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class PolicyCompilerTest {
    private static final ApplicationId OPS = new ApplicationId("ops");
    private static final ApplicationId RISK = new ApplicationId("risk");
    private static final SubjectId EAST = new SubjectId("east");
    private static final Reference READ = new Reference(OPS, "reader");
    private static final Reference EDIT = new Reference(OPS, "editor");
    private static final Reference OLD = new Reference(OPS, "retired");
    private static final List<Screen> SCREENS = List.of(
            new Screen("orders", Map.of("Refresh", true, "Edit", true, "Delete", false)),
            new Screen("customers", Map.of("Refresh", true)));
    private static final List<Role> ROLES = List.of(
            new Role("reader", true, List.of(grant("orders", "Refresh"), grant("customers", "Refresh"))),
            new Role("editor", true, List.of(grant("orders", "Edit", "Delete"))),
            new Role("retired", false, List.of(grant("orders", "Edit"))));

    private static Grants grant(String screen, String... options) {
        return new Grants(new Reference(OPS, screen), List.of(options));
    }

    private static User user(List<Reference> roles, Grants... overrides) {
        return new User(EAST, true, false, roles, List.of(overrides));
    }

    private static ApplicationPolicy compile(User... users) {
        return PolicyCompiler.compile(OPS, SCREENS, ROLES, List.of(users));
    }

    @Test
    void unionsActiveRolesInAnyOrderAndRespectsTheScreen() {
        var policy = compile(user(List.of(READ, EDIT)));
        assertEquals(policy, compile(user(List.of(EDIT, READ))));
        assertTrue(policy.allowsDisplayOption(OPS, EAST, "orders", "Refresh"));
        assertTrue(policy.allowsDisplayOption(OPS, EAST, "orders", "Edit"));
        assertFalse(policy.allowsDisplayOption(OPS, EAST, "orders", "Delete"));
        assertFalse(policy.allowsDisplayOption(OPS, EAST, "customers", "Edit"));
        assertFalse(compile(user(List.of(READ, OLD))).allowsDisplayOption(OPS, EAST, "orders", "Edit"));
    }

    @Test
    void replacesOnlyTheOverriddenScreenIncludingExplicitDenial() {
        var policy = compile(user(List.of(READ), grant("orders", "Edit", "Delete")));
        assertFalse(policy.allowsDisplayOption(OPS, EAST, "orders", "Refresh"));
        assertTrue(policy.allowsDisplayOption(OPS, EAST, "orders", "Edit"));
        assertFalse(policy.allowsDisplayOption(OPS, EAST, "orders", "Delete"));
        assertTrue(policy.allowsDisplayOption(OPS, EAST, "customers", "Refresh"));
        var denied = compile(user(List.of(READ, EDIT), grant("orders")));
        assertFalse(denied.allowsDisplayOption(OPS, EAST, "orders", "Edit"));
        assertFalse(denied.allowsDisplayOption(OPS, EAST, "orders", "Refresh"));
    }

    @Test
    void grantsCannotAdmitInactiveUnassignedOrUnknownSubjects() {
        var override = grant("orders", "Edit");
        for (var policy : List.of(compile(), compile(user(List.of(), override)), compile(user(List.of(OLD), override)),
                compile(new User(EAST, false, true, List.of(EDIT), List.of(override))))) {
            assertFalse(policy.canStart(OPS, EAST));
            assertFalse(policy.allowsDisplayOption(OPS, EAST, "orders", "Edit"));
            assertTrue(ApplicationPolicy.firstApplication(EAST, List.of(policy)).isEmpty());
        }
    }

    @Test
    void cannotReuseAnAssignmentAcrossApplicationsOrSubjects() {
        var policy = compile(user(List.of(EDIT)));
        assertFalse(policy.canStart(RISK, EAST));
        assertFalse(policy.allowsDisplayOption(RISK, EAST, "orders", "Edit"));
        assertFalse(policy.canStart(OPS, new SubjectId("studio-admin")));
        assertFalse(policy.canStart(OPS, null));
        assertFalse(policy.allowsDisplayOption(OPS, EAST, "unknown", "Edit"));
        assertFalse(policy.allowsDisplayOption(OPS, EAST, "orders", "unknown"));
        assertFalse(policy.toString().contains(EAST.value()));
    }

    @Test
    void selectsFirstAuthorizedDefaultOtherwiseFirstAuthorizedApplication() {
        var ops = compile(user(List.of(READ)));
        var preferred = compile(new User(EAST, true, true, List.of(READ), List.of()));
        var risk = PolicyCompiler.compile(RISK, List.of(), List.of(new Role("reader", true, List.of())),
                List.of(new User(EAST, true, true, List.of(new Reference(RISK, "reader")), List.of())));
        assertEquals(Optional.of(RISK), ApplicationPolicy.firstApplication(EAST, List.of(ops, risk)));
        assertEquals(Optional.of(OPS), ApplicationPolicy.firstApplication(EAST, List.of(preferred, risk)));
        assertEquals(Optional.of(OPS), ApplicationPolicy.firstApplication(EAST, List.of(ops)));
        assertEquals(Optional.of(RISK), ApplicationPolicy.firstApplication(EAST, List.of(compile(), risk)));
        assertThrows(IllegalArgumentException.class, () -> ApplicationPolicy.firstApplication(EAST, List.of(ops, preferred)));
    }

    @Test
    void rejectsForeignReferencesEvenWhenLocalNamesMatch() {
        invalid("/users/0/roles/0: missing or foreign reference",
                () -> compile(user(List.of(new Reference(RISK, "editor")))));
        invalid("/users/0/overrides/0/screen: missing or foreign reference",
                () -> compile(user(List.of(READ), new Grants(new Reference(RISK, "orders"), List.of("Edit")))));
    }

    @Test
    void diagnosesUnresolvedReferencesWithoutEchoingPrivateValues() {
        invalid("/users/0/roles/0: unknown role", () -> compile(user(List.of(new Reference(OPS, "private-role")))));
        invalid("/users/0/overrides/0/screen: unknown screen", () -> compile(user(List.of(READ), grant("private-screen"))));
        var inactive = new Role("inactive", false, List.of(grant("orders", "private-option")));
        invalid("/roles/0/grants/0/options/0: unknown option",
                () -> PolicyCompiler.compile(OPS, SCREENS, List.of(inactive), List.of()));
    }

    @Test
    void failsOnAmbiguousAssignmentsAndOverrides() {
        var reader = user(List.of(READ));
        invalid("/users/1/subject: duplicate subject", () -> compile(reader, reader));
        invalid("/users/0/roles/1: duplicate assignment", () -> compile(user(List.of(READ, READ))));
        invalid("/users/0/overrides/1/screen: duplicate screen grant",
                () -> compile(user(List.of(READ), grant("orders"), grant("orders", "Edit"))));
        invalid("/roles/1/id: duplicate role",
                () -> PolicyCompiler.compile(OPS, SCREENS, List.of(ROLES.getFirst(), ROLES.getFirst()), List.of()));
    }

    @Test
    void rejectsMissingGrantListsInsteadOfFallingBackToRoles() {
        invalid("/users/0/overrides/0/options: missing value",
                () -> compile(user(List.of(READ), new Grants(new Reference(OPS, "orders"), null))));
        invalid("/users/0/overrides: missing value",
                () -> compile(new User(EAST, true, false, List.of(READ), null)));
    }

    @Test
    void changingTheDraftCannotModifyTheCompiledPolicy() {
        var roles = new ArrayList<>(List.of(READ));
        var policy = compile(user(roles));
        roles.add(EDIT);
        assertFalse(policy.allowsDisplayOption(OPS, EAST, "orders", "Edit"));
        assertTrue(compile(user(roles)).allowsDisplayOption(OPS, EAST, "orders", "Edit"));
        assertThrows(UnsupportedOperationException.class, () -> policy.members().clear());
        assertThrows(UnsupportedOperationException.class, () -> policy.members().get(EAST).options().get("orders").add("Edit"));
    }

    private static void invalid(String message, Runnable action) {
        assertEquals(message, assertThrows(IllegalArgumentException.class, action::run).getMessage());
    }
}
