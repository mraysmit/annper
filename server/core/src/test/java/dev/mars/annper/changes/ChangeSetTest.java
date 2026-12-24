package dev.mars.annper.changes;

import static dev.mars.annper.changes.ChangeSet.Action.DELETE;
import static dev.mars.annper.changes.ChangeSet.Action.INSERT;
import static dev.mars.annper.changes.ChangeSet.Action.UPDATE;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import dev.mars.annper.changes.ChangeSet.Edit;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class ChangeSetTest {
    @Test
    void freezesFieldsAndNormalizesTheirOrder() {
        var fields = new HashMap<String, Object>();
        fields.put("z", true);
        fields.put("a", "text");
        var original = insert(fields);
        fields.clear();
        assertEquals(insert(Map.of("a", "text", "z", true)).digest(1), original.digest(1));
        assertNotEquals(original.digest(1), original.digest(2));
        assertNotEquals(original.digest(1), new ChangeSet("west", original.edits()).digest(1));
        assertThrows(UnsupportedOperationException.class, () -> original.edits().getFirst().fields().clear());
    }

    @Test
    void distinguishesMissingNullEmptyAndTypedValues() {
        var withNull = new HashMap<String, Object>();
        withNull.put("a", null);
        var variants = List.of(insert(Map.of()), insert(withNull), insert(Map.of("a", "")),
                insert(Map.of("a", "0")), insert(Map.of("a", 0L)), insert(Map.of("a", false)));
        assertEquals(variants.size(), variants.stream().map(change -> change.digest(1)).distinct().count());
        assertEquals(insert(Map.of("a", new BigDecimal("1.00"))).digest(1),
                insert(Map.of("a", BigDecimal.ONE)).digest(1));
    }

    @Test
    void rejectsRepeatedTargetsIncludingDifferentActionsOrVersions() {
        var update = new Edit(UPDATE, 1, 1, Map.of("name", "first"));
        var delete = new Edit(DELETE, 1, 2, Map.of());
        assertThrows(IllegalArgumentException.class, () -> new ChangeSet("east", List.of(update, delete)));
        assertThrows(IllegalArgumentException.class, () -> new ChangeSet("east", List.of(delete, delete)));
        assertThrows(IllegalArgumentException.class, () -> new Edit(UPDATE, 1, 0, Map.of("name", "x")));
        assertThrows(IllegalArgumentException.class, () -> insert(Map.of("a", 0.1d)));
    }

    private static ChangeSet insert(Map<String, Object> fields) {
        return new ChangeSet("east", List.of(new Edit(INSERT, 0, 0, fields)));
    }
}
