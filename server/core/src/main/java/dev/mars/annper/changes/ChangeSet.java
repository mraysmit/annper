package dev.mars.annper.changes;

import dev.mars.annper.values.Digest;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Collections;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;

/** Ordered writes to one authorized target. The partition comes from the trusted row scope. */
public record ChangeSet(String partition, List<Edit> edits) {

    public ChangeSet {
        if (partition.isBlank()) throw new IllegalArgumentException("Missing row scope");
        edits = List.copyOf(edits);
        if (edits.isEmpty()) throw new IllegalArgumentException("An empty change cannot be submitted");
        var targets = new HashSet<Long>();
        for (var edit : edits) {
            if (edit.action() != Action.INSERT && !targets.add(edit.id())) {
                throw new IllegalArgumentException("A row may appear only once in a change");
            }
        }
    }

    public enum Action { INSERT, UPDATE, DELETE }

    /** Inserts request a generated key. Updates and logical deletes require the original version. */
    public record Edit(Action action, long id, long version, Map<String, Object> fields) {
        public Edit {
            Objects.requireNonNull(action);
            if (action == Action.INSERT ? id != 0 || version != 0 : id <= 0 || version <= 0) {
                throw new IllegalArgumentException("Invalid key or row version");
            }
            if (action == Action.UPDATE && fields.isEmpty()) throw new IllegalArgumentException("Update needs fields");
            if (action == Action.DELETE && !fields.isEmpty()) throw new IllegalArgumentException("Delete cannot set fields");
            fields = snapshot(fields);
        }
    }

    /** Small binary fields have an immutable representation, including for digest comparison. */
    public record Binary(String hex) {
        public Binary {
            hex = HexFormat.of().formatHex(HexFormat.of().parseHex(hex));
        }

        public byte[] bytes() {
            return HexFormat.of().parseHex(hex);
        }
    }

    // Map.copyOf rejects explicit nulls. Sort the snapshot for a stable digest.
    static Map<String, Object> snapshot(Map<String, Object> fields) {
        var copy = new TreeMap<String, Object>();
        fields.forEach((name, value) -> {
            if (name.isBlank()) throw new IllegalArgumentException("Missing column ID");
            if (value != null && !(value instanceof String || value instanceof Long || value instanceof Boolean
                    || value instanceof BigDecimal || value instanceof LocalDate || value instanceof LocalTime
                    || value instanceof Instant || value instanceof Binary)) {
                throw new IllegalArgumentException("Unsupported field type");
            }
            copy.put(name, value);
        });
        return Collections.unmodifiableMap(copy);
    }

    /** Field order is immaterial. Edit order, types, explicit nulls, scope and the definition version matter. */
    public Digest digest(int definitionVersion) {
        var input = new StringBuilder();
        append(input, Integer.toString(definitionVersion));
        append(input, partition);
        for (var edit : edits) {
            append(input, edit.action().name());
            append(input, Long.toString(edit.id()));
            append(input, Long.toString(edit.version()));
            append(input, Integer.toString(edit.fields().size()));
            edit.fields().forEach((name, value) -> {
                append(input, name);
                append(input, value == null ? "null" : value.getClass().getSimpleName());
                if (value != null) append(input, switch (value) {
                    case BigDecimal number -> number.stripTrailingZeros().toString();
                    case Binary binary -> binary.hex();
                    default -> value.toString();
                });
            });
        }
        return Digest.of(input.toString());
    }

    private static void append(StringBuilder input, String part) {
        input.append(part.length()).append(':').append(part);
    }
}
