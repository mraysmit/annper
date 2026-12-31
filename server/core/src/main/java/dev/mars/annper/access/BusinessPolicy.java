package dev.mars.annper.access;

import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/** Server-owned permissions for a catalogue. A displayed command alone grants no business rights. */
public record BusinessPolicy(Map<String, Dataset> datasets, Set<String> regions,
                             Map<String, Set<String>> readRoles, Map<String, Lookup> lookups) {
    public static final Set<String> MUTATIONS = Set.of("New", "Edit", "Delete", "Save", "Add", "Remove");

    public BusinessPolicy {
        datasets = Map.copyOf(datasets);
        regions = Set.copyOf(regions);
        var rules = new HashMap<String, Set<String>>();
        readRoles.forEach((id, roles) -> rules.put(id, Set.copyOf(roles)));
        readRoles = Map.copyOf(rules);
        lookups = Map.copyOf(lookups);
        if (!datasets.keySet().containsAll(readRoles.keySet())) throw new IllegalArgumentException("Unknown screen");
        for (var entry : lookups.entrySet()) {
            var dataset = datasets.get(entry.getKey());
            if (dataset == null || !dataset.visible.containsAll(entry.getValue().fields)) {
                throw new IllegalArgumentException("Invalid lookup projection");
            }
        }
    }

    public record Lookup(Set<String> screens, Set<String> fields) {
        public Lookup {
            screens = Set.copyOf(screens);
            fields = Set.copyOf(fields);
        }
    }

    /** The catalogue grants eligible roles. The current publication can further restrict their screens. */
    public boolean canRead(ApplicationPolicy.Membership member, String region, String screen) {
        if (member == null || region == null || !regions.contains(region) || screen == null
                || Collections.disjoint(readRoles.getOrDefault(screen, Set.of()), member.activeRoles())) return false;
        return member.options().getOrDefault(screen, Set.of()).stream()
                .anyMatch(option -> editor(member, region) || !MUTATIONS.contains(option));
    }

    public boolean canLookup(ApplicationPolicy.Membership member, String region, String dataset) {
        var rule = lookups.get(dataset);
        return rule != null && rule.screens.stream().anyMatch(screen -> canRead(member, region, screen));
    }

    public ReadScope lookup(ApplicationPolicy.Membership member, String region, String dataset) {
        if (dataset == null || !canLookup(member, region, dataset)) throw denied();
        return new ReadScope(dataset, datasets.get(dataset).regional ? region : null, lookups.get(dataset).fields);
    }

    public record Dataset(boolean regional, Set<String> visible, Set<String> editorOnly, Set<String> writable,
                          boolean requiresEdit) {
        public Dataset {
            visible = Set.copyOf(visible);
            editorOnly = Set.copyOf(editorOnly);
            writable = Set.copyOf(writable);
            if (!Collections.disjoint(visible, editorOnly)
                    || writable.stream().anyMatch(Set.of("id", "version", "region", "updatedAt")::contains)) {
                throw new IllegalArgumentException("Invalid field permissions");
            }
            for (String field : writable) {
                if (!visible.contains(field) && !editorOnly.contains(field)) {
                    throw new IllegalArgumentException("Unregistered write field");
                }
            }
        }
    }

    /** Feed this scope to the query before filtering, sorting, paging or counting. */
    public record ReadScope(String dataset, String region, Set<String> fields) {
        public ReadScope {
            fields = Set.copyOf(fields);
        }

        /** The adapter supplies the trusted row, including the region even if it was not requested. */
        public Map<String, Object> project(Map<String, Object> row) {
            if (region != null && !region.equals(row.get("region"))) throw denied();
            if (!row.keySet().containsAll(fields)) throw denied();
            var result = new HashMap<String, Object>();
            fields.forEach(field -> result.put(field, row.get(field)));
            return Collections.unmodifiableMap(result);
        }
    }

    /** Referenced fields include filter, sort, group and aggregate inputs, even when absent from the result. */
    public ReadScope read(ApplicationPolicy.Membership member, String region, String dataset,
                          Set<String> fields, Set<String> referenced) {
        if (!canRead(member, region, dataset)) throw denied();
        var rule = datasets.get(dataset);
        if (fields == null || fields.isEmpty() || referenced == null) throw denied();
        for (var names : java.util.List.of(fields, referenced)) {
            for (var name : names) {
                if (name == null || !(rule.visible.contains(name)
                        || editor(member, region) && rule.editorOnly.contains(name))) throw denied();
            }
        }
        return new ReadScope(dataset, rule.regional ? region : null, fields);
    }

    public enum Command { INSERT, UPDATE, DELETE }

    public void checkChange(ApplicationPolicy.Membership member, String region, String dataset,
                            Command command, Set<String> fields) {
        if (!canRead(member, region, dataset)) throw denied();
        var rule = datasets.get(dataset);
        if (!editor(member, region) || rule.writable.isEmpty() || command == null || fields == null
                || !rule.writable.containsAll(fields)) throw denied();
        var options = member.options().getOrDefault(dataset, Set.of());
        boolean allowed = switch (command) {
            case INSERT -> options.contains("New") && options.contains("Save");
            case UPDATE -> !fields.isEmpty() && options.contains("Save") && (!rule.requiresEdit || options.contains("Edit"));
            case DELETE -> fields.isEmpty() && options.contains("Delete");
        };
        if (!allowed) throw denied();
    }

    public static boolean editor(ApplicationPolicy.Membership member, String region) {
        // Mixed assignments retain the reader restriction.
        return "EU".equals(region) && member.activeRoles().contains("editor") && !member.activeRoles().contains("reader");
    }

    private static SecurityException denied() {
        return new SecurityException("Business request denied");
    }
}
