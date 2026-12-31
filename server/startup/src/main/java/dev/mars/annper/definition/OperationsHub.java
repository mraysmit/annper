package dev.mars.annper.definition;

import static dev.mars.annper.release.ProviderCatalogue.Source.PROCEDURE;
import static dev.mars.annper.release.ProviderCatalogue.Source.VIEW;

import dev.mars.annper.access.BusinessPolicy;
import dev.mars.annper.access.BusinessPolicy.Dataset;
import dev.mars.annper.release.ProviderCatalogue;
import dev.mars.annper.release.ProviderCatalogue.Binding;
import dev.mars.annper.release.ProviderCatalogue.Capability;
import dev.mars.annper.values.ApplicationId;
import jakarta.enterprise.inject.Produces;
import jakarta.inject.Singleton;
import java.util.Map;
import java.util.Set;

/** ADR-022 pins the logical catalogue independently of anything an author submits. No business connection is opened. */
public class OperationsHub {
    @org.eclipse.microprofile.config.inject.ConfigProperty(name = "annper.inventory", defaultValue = "false")
    boolean inventory;

    @org.eclipse.microprofile.config.inject.ConfigProperty(name = "annper.extended", defaultValue = "false")
    boolean extended;

    @Produces
    @Singleton
    public ApplicationCatalogue catalogue() {
        return catalogue(inventory, extended);
    }

    public static ApplicationCatalogue catalogue(boolean inventory, boolean extended) {
        var provider = new ProviderCatalogue(new ApplicationId("ops"), "ops-db", true, Map.of(
                "orders", new Binding(VIEW, "orders-view", "orders-table", "id", "version"),
                "customers", new Binding(PROCEDURE, "customers-query", "customers-table", "id", "version"),
                "products", new Binding(VIEW, "products-view", null, "id", "version"),
                "employees", new Binding(VIEW, "employees-view", null, "id", "version")), Map.of(
                "orders", writable(Capability.READ_VIEW),
                "customers", writable(Capability.CALL_PROCEDURE),
                "products", Set.of(Capability.READ_VIEW, Capability.FIELD_PROJECTION),
                "employees", Set.of(Capability.READ_VIEW, Capability.FIELD_PROJECTION)));
        var base = new ApplicationCatalogue("ops-b3.1", "en-GB", provider, Map.of(
                "orders", Set.of("New", "Edit", "Save", "Delete", "Refresh", "Filter", "Search", "GroupBy", "Detach"),
                "customers", Set.of("Previous", "Next", "New", "Save", "Delete", "Refresh", "Detach")), business());
        if (!inventory && !extended) return base;
        var bindings = new java.util.HashMap<>(provider.datasets());
        bindings.put("inventory", new Binding(VIEW, "inventory-view", "inventory-table", "id", "version"));
        var capabilities = new java.util.HashMap<>(provider.capabilities());
        capabilities.put("inventory", Set.of(Capability.READ_VIEW, Capability.REGION_SCOPE, Capability.FIELD_PROJECTION,
                Capability.UPDATE, Capability.UPDATE_ONLY, Capability.VERSION_CHECK, Capability.ATOMIC_BATCH, Capability.RECEIPT));
        var screens = new java.util.HashMap<>(base.screens());
        screens.put("inventory", Set.of("Previous", "Next", "Save", "Refresh", "Detach"));
        var datasets = new java.util.HashMap<>(base.business().datasets());
        datasets.put("inventory", new Dataset(true, Set.of("id","version","product","region","warehouse",
                "onHand","reserved","available","reorderAt","status"), Set.of(), Set.of("available"), false));
        if (extended) {
            for (String id : Set.of("regions", "sales")) {
                bindings.put(id, new Binding(VIEW, id + "-view", null, "id", "version"));
                capabilities.put(id, Set.of(Capability.READ_VIEW, Capability.FIELD_PROJECTION, Capability.REGION_SCOPE));
            }
            screens.put("regions", Set.of("Refresh", "Detach"));
            screens.put("sales", Set.of("Refresh", "Detach", "Filter"));
            datasets.put("regions", new Dataset(true, Set.of("id","version","region","parentId","name",
                    "type","status","owner","parent","childCount"), Set.of(), Set.of(), false));
            datasets.put("sales", new Dataset(true, Set.of("id","version","region","month","actual","target"),
                    Set.of(), Set.of(), false));
            bindings.put("associations", new Binding(VIEW, "associations-view", "associations-table", "id", "version"));
            capabilities.put("associations", capabilities.get("inventory"));
            screens.put("associations", Set.of("Refresh","Detach","Save","Add","Remove"));
            datasets.put("associations", new Dataset(true, Set.of("id","version","region","customer","product","linked"),
                    Set.of(), Set.of("linked"), false));
        }
        return new ApplicationCatalogue(extended ? "ops-extended.1" : "ops-inventory.1", base.locale(),
                new ProviderCatalogue(provider.application(), provider.connection(), true, bindings, capabilities),
                screens, permissions(datasets));
    }

    private static BusinessPolicy business() {
        var lookup = new Dataset(false, Set.of("id", "name"), Set.of(), Set.of(), false);
        return permissions(Map.of(
                "orders", new Dataset(true,
                        Set.of("id", "version", "customer", "region", "product", "orderDate", "amount",
                                "status", "owner", "updatedAt"), Set.of(),
                        Set.of("customer", "product", "orderDate", "amount", "status", "owner"), true),
                "customers", new Dataset(true,
                        Set.of("id", "version", "region", "name", "segment", "email", "phone", "active",
                                "accountManager", "notes"), Set.of("creditLimit"),
                        Set.of("name", "segment", "email", "phone", "creditLimit", "active", "accountManager", "notes"),
                        false),
                "products", lookup, "employees", lookup));
    }

    private static BusinessPolicy permissions(Map<String, Dataset> datasets) {
        var readers = Set.of("reader", "editor");
        var roles = new java.util.HashMap<>(Map.of("orders", readers, "customers", readers,
                "sales", readers, "regions", readers, "inventory", readers, "associations", readers));
        roles.keySet().retainAll(datasets.keySet());
        var labels = Set.of("id", "name");
        return new BusinessPolicy(datasets, Set.of("EU", "UK"), roles, Map.of(
                "customers", new BusinessPolicy.Lookup(Set.of("orders", "associations"), Set.of("id", "name", "active")),
                "products", new BusinessPolicy.Lookup(Set.of("orders", "inventory", "associations"), labels),
                "employees", new BusinessPolicy.Lookup(Set.of("customers"), labels)));
    }

    private static Set<Capability> writable(Capability read) {
        return Set.of(read, Capability.FIELD_PROJECTION, Capability.REGION_SCOPE, Capability.INSERT,
                Capability.UPDATE, Capability.LOGICAL_DELETE, Capability.GENERATED_KEY,
                Capability.VERSION_CHECK, Capability.ATOMIC_BATCH, Capability.RECEIPT);
    }
}
