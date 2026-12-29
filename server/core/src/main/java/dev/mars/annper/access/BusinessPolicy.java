package dev.mars.annper.access;

import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/** Server-owned permissions for a catalogue. A displayed command alone grants no business rights. */
public record BusinessPolicy(Map<String, Dataset> datasets, Set<String> regions) {
    public BusinessPolicy {
        datasets = Map.copyOf(datasets);
        regions = Set.copyOf(regions);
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
        var rule = lookup(member, region, dataset);
        if (fields == null || fields.isEmpty() || referenced == null) throw denied();
        for (var names : java.util.List.of(fields, referenced)) {
            for (var name : names) {
                if (name == null || !(rule.visible.contains(name)
                        || editor(member) && rule.editorOnly.contains(name))) throw denied();
            }
        }
        return new ReadScope(dataset, rule.regional ? region : null, fields);
    }

    public enum Command { INSERT, UPDATE, DELETE }

    public void checkChange(ApplicationPolicy.Membership member, String region, String dataset,
                            Command command, Set<String> fields) {
        var rule = lookup(member, region, dataset);
        if (!editor(member) || rule.writable.isEmpty() || command == null || fields == null
                || !rule.writable.containsAll(fields)) throw denied();
        var options = member.options().getOrDefault(dataset, Set.of());
        boolean allowed = switch (command) {
            case INSERT -> options.contains("New") && options.contains("Save");
            case UPDATE -> !fields.isEmpty() && options.contains("Save") && (!rule.requiresEdit || options.contains("Edit"));
            case DELETE -> fields.isEmpty() && options.contains("Delete");
        };
        if (!allowed) throw denied();
    }

    private Dataset lookup(ApplicationPolicy.Membership member, String region, String dataset) {
        if (member == null || region == null || !regions.contains(region) || dataset == null
                || !datasets.containsKey(dataset) || !(editor(member) || member.activeRoles().contains("reader"))) {
            throw denied();
        }
        return datasets.get(dataset);
    }

    private static boolean editor(ApplicationPolicy.Membership member) {
        // Mixed assignments retain the reader restriction.
        return member.activeRoles().contains("editor") && !member.activeRoles().contains("reader");
    }

    private static SecurityException denied() {
        return new SecurityException("Business request denied");
    }
}
