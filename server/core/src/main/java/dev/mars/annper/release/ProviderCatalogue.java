package dev.mars.annper.release;

import dev.mars.annper.values.ApplicationId;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/** Approved logical objects for one application's connection. No physical names or credentials. */
public record ProviderCatalogue(ApplicationId application, String connection, boolean active,
                                Map<String, Binding> datasets, Map<String, Set<Capability>> capabilities) {
    public enum Source { VIEW, PROCEDURE }
    public enum Capability {
        READ_VIEW, CALL_PROCEDURE, REGION_SCOPE, FIELD_PROJECTION, INSERT, UPDATE, LOGICAL_DELETE,
        GENERATED_KEY, VERSION_CHECK, ATOMIC_BATCH, RECEIPT, UPDATE_ONLY
    }

    /** A null target means read-only. Each writable dataset has exactly one local target. */
    public record Binding(Source source, String read, String target, String key, String version) {
        public Binding {
            Objects.requireNonNull(source);
            if (read.isBlank() || target != null && target.isBlank() || key.isBlank() || version.isBlank()) {
                throw new IllegalArgumentException("Blank provider object or field");
            }
        }
    }

    public ProviderCatalogue {
        Objects.requireNonNull(application);
        datasets = Map.copyOf(datasets);
        capabilities = capabilities.entrySet().stream().collect(Collectors.toUnmodifiableMap(
                Map.Entry::getKey, entry -> Set.copyOf(entry.getValue())));
        if (!datasets.keySet().equals(capabilities.keySet())) {
            throw new IllegalArgumentException("/datasets: incomplete provider capabilities");
        }
        if (connection.isBlank() || datasets.isEmpty() || datasets.keySet().stream().anyMatch(String::isBlank)) {
            throw new IllegalArgumentException("Invalid connection catalogue");
        }
    }

    /** Require the complete approved dataset set. Never infer a write mapping from a read mapping. */
    public void validate(ApplicationId owner, String requested, Map<String, Binding> bindings) {
        if (!active || !application.equals(owner) || !connection.equals(requested)) {
            throw new IllegalArgumentException("/connection: unavailable application connection");
        }
        if (!datasets.keySet().equals(bindings.keySet())) {
            throw new IllegalArgumentException("/datasets: missing or unknown dataset");
        }
        for (String id : datasets.keySet().stream().sorted().toList()) {
            var expected = datasets.get(id);
            var actual = bindings.get(id);
            String path = "/datasets/" + id;
            if (actual == null || actual.source() != expected.source() || !expected.read().equals(actual.read())) {
                throw new IllegalArgumentException(path + ": unapproved read source");
            }
            if (!Objects.equals(expected.target(), actual.target())) {
                throw new IllegalArgumentException(path + "/target: unapproved change target");
            }
            if (!expected.key().equals(actual.key())) throw new IllegalArgumentException(path + "/key: unapproved key");
            if (!expected.version().equals(actual.version())) {
                throw new IllegalArgumentException(path + "/version: unapproved version field");
            }
            var available = capabilities.get(id);
            require(available, path, actual.source() == Source.VIEW ? Capability.READ_VIEW : Capability.CALL_PROCEDURE);
            require(available, path, Capability.FIELD_PROJECTION);
            if (actual.target() != null) {
                for (var capability : new Capability[] {Capability.REGION_SCOPE, Capability.UPDATE,
                        Capability.VERSION_CHECK, Capability.ATOMIC_BATCH, Capability.RECEIPT}) {
                    require(available, path + "/target", capability);
                }
                if (!available.contains(Capability.UPDATE_ONLY)) {
                    require(available, path + "/target", Capability.INSERT);
                    require(available, path + "/target", Capability.LOGICAL_DELETE);
                    require(available, path + "/target", Capability.GENERATED_KEY);
                }
            }
        }
    }

    private static void require(Set<Capability> available, String path, Capability capability) {
        if (!available.contains(capability)) {
            throw new IllegalArgumentException(path + ": provider does not support " + capability);
        }
    }
}
