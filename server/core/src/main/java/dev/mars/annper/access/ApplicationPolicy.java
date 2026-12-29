package dev.mars.annper.access;

import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.SubjectId;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

/**
 * Compiled application membership and display options for one definition.
 * Call with the current published policy and the subject from the verified server session.
 * Display options alone never authorize data access or command execution.
 */
public record ApplicationPolicy(ApplicationId application, Map<SubjectId, Membership> members) {

    public ApplicationPolicy {
        Objects.requireNonNull(application);
        members = Map.copyOf(members);
    }

    public record Membership(boolean preferred, Map<String, Set<String>> options, Set<String> activeRoles) {
        public Membership {
            activeRoles = Set.copyOf(activeRoles);
            var copy = new HashMap<String, Set<String>>();
            options.forEach((screen, names) -> copy.put(screen, Set.copyOf(names)));
            options = Map.copyOf(copy);
        }
    }

    public boolean canStart(ApplicationId requested, SubjectId subject) {
        return application.equals(requested) && subject != null && members.containsKey(subject);
    }

    public boolean allowsDisplayOption(ApplicationId requested, SubjectId subject, String screen, String option) {
        if (!canStart(requested, subject) || screen == null || option == null) return false;
        return members.get(subject).options().getOrDefault(screen, Set.of()).contains(option);
    }

    /** Published applications in the selected group's configured order. Multiple active versions are ambiguous. */
    public static Optional<ApplicationId> firstApplication(SubjectId subject, List<ApplicationPolicy> published) {
        if (subject == null) return Optional.empty();
        var seen = new HashSet<ApplicationId>();
        ApplicationId first = null;
        ApplicationId preferred = null;
        for (var policy : published) {
            if (!seen.add(policy.application)) throw new IllegalArgumentException("Duplicate published application");
            var member = policy.members.get(subject);
            if (member == null) continue;
            if (first == null) first = policy.application;
            if (preferred == null && member.preferred()) preferred = policy.application;
        }
        return Optional.ofNullable(preferred == null ? first : preferred);
    }

    @Override
    public String toString() {
        return "ApplicationPolicy[application=" + application + ", members=" + members.size() + "]";
    }
}
