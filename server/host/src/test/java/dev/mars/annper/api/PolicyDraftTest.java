package dev.mars.annper.api;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dev.mars.annper.definition.PolicyDraft;
import dev.mars.annper.access.ApplicationPolicy;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.SubjectId;
import org.junit.jupiter.api.Test;

class PolicyDraftTest {
    private static final ApplicationId OPS = new ApplicationId("ops");
    private static final String DRAFT = """
            {"schemaVersion":"1.0.0","application":"ops",
             "screens":[{"id":"orders","options":{"Refresh":true,"Edit":false}}],
             "roles":[{"id":"reader","active":true,"grants":[
               {"screen":{"application":"ops","id":"orders"},"options":["Refresh","Edit"]}]}],
             "users":[{"subject":"east","active":true,"preferred":false,
               "roles":[{"application":"ops","id":"reader"}],"overrides":[]}]}
            """;

    @Test
    void parsesTheTypedPolicyAndResolvesGrants() {
        var policy = compile(DRAFT);
        var east = new SubjectId("east");
        assertTrue(policy.allowsDisplayOption(OPS, east, "orders", "Refresh"));
        assertFalse(policy.allowsDisplayOption(OPS, east, "orders", "Edit"));
        assertEquals(policy, compile(DRAFT.replace("\n", "")));
    }

    @Test
    void rejectsMalformedDuplicateAndTrailingInputWithoutEchoingIt() {
        invalid(DRAFT + "{}", "/:");
        invalid(DRAFT.replace("\"east\"", "\"east\",\"subject\":\"private-value\""), "/:");
        invalid("{", "/:");
        invalid("", "/:");
    }

    @Test
    void refusesUnknownSchemaAndForeignBindings() {
        invalid(DRAFT.replace("1.0.0", "2.0.0"), "/schemaVersion:");
        invalid(DRAFT.replaceFirst("ops", "risk"), "/application:");
        invalid(DRAFT.replace("\"ops\",\"id\":\"reader\"", "\"risk\",\"id\":\"reader\""), "/users/0/roles/0:");
        invalid(DRAFT.replace("\"Refresh\",", "\"private-value\","), "/roles/0/grants/0/options/0:");
    }

    @Test
    void rejectsExtraPropertiesMissingGrantsAndCoercions() {
        invalid(DRAFT.replace("\"east\"", "\"east\",\"password\":\"private-value\""), "/users/0:");
        invalid(DRAFT.replace("\"east\"", "123"), "/users/0/subject:");
        invalid(DRAFT.replace("\"preferred\":false", "\"preferred\":\"false\""), "/users/0/preferred:");
        invalid(DRAFT.replace(",\"overrides\":[]", ""), "/users/0/overrides:");
        invalid(DRAFT.replace("\"Edit\":false", "\"Edit\":null"), "/screens/0/options:");
        invalid(DRAFT.replace("\"grants\":[", "\"sql\":\"private-value\",\"grants\":["), "/roles/0:");
    }

    private static ApplicationPolicy compile(String draft) {
        return PolicyDraft.compile(OPS, draft.getBytes(UTF_8));
    }

    private static void invalid(String draft, String path) {
        var failure = assertThrows(IllegalArgumentException.class, () -> compile(draft));
        assertTrue(failure.getMessage().startsWith(path), failure::getMessage);
        assertFalse(failure.getMessage().contains("private-value"));
    }
}
