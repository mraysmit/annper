package dev.mars.annper.release;

import dev.mars.annper.access.ApplicationPolicy;
import dev.mars.annper.access.ApplicationPolicy.Membership;
import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.SubjectId;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Resolves the membership and display-option part of one typed application draft. */
public final class PolicyCompiler {
    private PolicyCompiler() {}

    public record Reference(ApplicationId application, String id) {}
    /** Each declared option has its own enabled flag, independent of security grants. */
    public record Screen(String id, Map<String, Boolean> options) {}
    public record Grants(Reference screen, List<String> options) {}
    public record Role(String id, boolean active, List<Grants> grants) {}
    public record User(SubjectId subject, boolean active, boolean preferred, List<Reference> roles,
                       List<Grants> overrides) {}

    public static ApplicationPolicy compile(ApplicationId application, List<Screen> screens,
                                            List<Role> roles, List<User> users) {
        required(application, "/application");
        required(screens, "/screens");
        required(roles, "/roles");
        required(users, "/users");
        var catalogue = new HashMap<String, Screen>();
        for (int i = 0; i < screens.size(); i++) {
            String path = "/screens/" + i;
            var screen = required(screens.get(i), path);
            checkId(screen.id(), path + "/id");
            if (catalogue.put(screen.id(), screen) != null) throw invalid(path + "/id", "duplicate screen");
            required(screen.options(), path + "/options").forEach((name, enabled) -> {
                checkId(name, path + "/options");
                if (enabled == null) throw invalid(path + "/options", "missing enabled flag");
            });
        }

        var active = new HashMap<String, Map<String, Set<String>>>();
        var declared = new HashSet<String>();
        for (int i = 0; i < roles.size(); i++) {
            String path = "/roles/" + i;
            var role = required(roles.get(i), path);
            checkId(role.id(), path + "/id");
            if (!declared.add(role.id())) throw invalid(path + "/id", "duplicate role");
            var grants = resolve(application, catalogue, role.grants(), path + "/grants");
            if (role.active()) active.put(role.id(), grants);
        }

        var subjects = new HashSet<SubjectId>();
        var members = new HashMap<SubjectId, Membership>();
        for (int i = 0; i < users.size(); i++) {
            String path = "/users/" + i;
            var user = required(users.get(i), path);
            if (user.subject() == null) throw invalid(path + "/subject", "missing subject");
            if (!subjects.add(user.subject())) throw invalid(path + "/subject", "duplicate subject");
            var assigned = new HashSet<String>();
            var effective = new HashMap<String, Set<String>>();
            required(user.roles(), path + "/roles");
            var activeRoles = new HashSet<String>();
            for (int j = 0; j < user.roles().size(); j++) {
                String location = path + "/roles/" + j;
                String id = local(application, user.roles().get(j), location);
                if (!declared.contains(id)) throw invalid(location, "unknown role");
                if (!assigned.add(id)) throw invalid(location, "duplicate assignment");
                var grants = active.get(id);
                if (grants == null) continue;
                activeRoles.add(id);
                grants.forEach((screen, options) ->
                        effective.computeIfAbsent(screen, ignored -> new HashSet<>()).addAll(options));
            }
            // Even an empty override replaces all role grants for that screen. Validate inactive entries too.
            effective.putAll(resolve(application, catalogue, user.overrides(), path + "/overrides"));
            if (user.active() && !activeRoles.isEmpty()) {
                members.put(user.subject(), new Membership(user.preferred(), effective, activeRoles));
            }
        }
        return new ApplicationPolicy(application, members);
    }

    private static Map<String, Set<String>> resolve(ApplicationId application, Map<String, Screen> screens,
                                                    List<Grants> grants, String path) {
        var result = new HashMap<String, Set<String>>();
        required(grants, path);
        for (int i = 0; i < grants.size(); i++) {
            String location = path + "/" + i;
            var row = required(grants.get(i), location);
            String id = local(application, row.screen(), location + "/screen");
            var screen = screens.get(id);
            if (screen == null) throw invalid(location + "/screen", "unknown screen");
            var options = new HashSet<String>();
            if (result.put(id, options) != null) throw invalid(location + "/screen", "duplicate screen grant");
            required(row.options(), location + "/options");
            for (int j = 0; j < row.options().size(); j++) {
                String name = row.options().get(j);
                String optionPath = location + "/options/" + j;
                checkId(name, optionPath);
                if (!screen.options().containsKey(name)) throw invalid(optionPath, "unknown option");
                if (!options.add(name)) throw invalid(optionPath, "duplicate option");
            }
            options.removeIf(name -> !screen.options().get(name));
        }
        return result;
    }

    private static String local(ApplicationId application, Reference reference, String path) {
        if (reference == null || !application.equals(reference.application())) {
            throw invalid(path, "missing or foreign reference");
        }
        checkId(reference.id(), path);
        return reference.id();
    }

    private static void checkId(String id, String path) {
        if (id == null || id.isBlank()) throw invalid(path, "missing identifier");
    }

    private static <T> T required(T value, String path) {
        if (value == null) throw invalid(path, "missing value");
        return value;
    }

    private static IllegalArgumentException invalid(String path, String reason) {
        return new IllegalArgumentException(path + ": " + reason);
    }
}
