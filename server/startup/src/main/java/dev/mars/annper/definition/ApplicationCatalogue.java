package dev.mars.annper.definition;

import dev.mars.annper.access.BusinessPolicy;
import dev.mars.annper.release.ProviderCatalogue;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/** Trusted inputs for interpreting a published definition. */
public record ApplicationCatalogue(String version, String locale, ProviderCatalogue provider,
                                   Map<String, Set<String>> screens, BusinessPolicy business) {
    public ApplicationCatalogue {
        if (!business.datasets().keySet().equals(provider.datasets().keySet())) {
            throw new IllegalArgumentException("Missing dataset policy");
        }
        business.datasets().forEach((name, rule) -> {
            if (rule.writable().isEmpty() != (provider.datasets().get(name).target() == null)) {
                throw new IllegalArgumentException("Change target and policy disagree");
            }
        });
        screens = screens.entrySet().stream().collect(Collectors.toUnmodifiableMap(
                Map.Entry::getKey, entry -> Set.copyOf(entry.getValue())));
    }

    public String compilerIdentity() {
        return version + "/" + HubSchema.VERSION;
    }
}
