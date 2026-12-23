# annper functional design

**Version 1.1 · Working guide · Updated 23 December 2026**

The [controlled document register](controlled/annper-document-control.md#3-document-register) governs scope, precedence and approvals. This working document records no new approvals.

**Contents**

- [Product and scope](#product-and-scope) · [First workflow](#first-workflow) · [Acceptance and compatibility](#acceptance-and-compatibility)

## Product and scope

annper Studio lets configurators define applications, screens, permissions and releases. Workspace lets authorized users work with a published application. Both experiences must follow the [controlled functional specification](controlled/annper-functional-specification.md). Consult the [traceability matrix](generated/annper-requirements-traceability.md) for individual requirements and evidence.

| User | Outcome | Primary reference |
| --- | --- | --- |
| Configurator | Author the application catalogue, preview changes in isolation, resolve validation failures and submit a version for review. | [Application definition](controlled/annper-functional-specification.md#34-configuration-to-be-authored) |
| Reviewer and publisher | Review the exact revision, approve within granted scope, publish or withdraw it and verify the active version. | [Controlled design](controlled/annper-modern-web-system-design.md#11-metadata-platform) |
| Workspace user | Choose an authorized application, open screens, filter records and work across tabs and detached views. | [Navigation](controlled/annper-functional-specification.md#10-navigation-and-personal-menus) |
| Editor | Save permitted changes, reconcile stale versions and recover an interrupted save without submitting a duplicate. | [Record behavior](controlled/annper-functional-specification.md#18-create-read-update-and-delete-behavior) |
| Support | Identify the operation and its outcome, then guide recovery within the user's permissions. | [Diagnostics](controlled/annper-functional-specification.md#22-messages-status-logging-and-diagnostics) |

## First workflow

The [approved Operations Hub scope](controlled/annper-architecture-decisions.md#adr-011--operations-hub-scope) starts with **Order register** and **Customer records**. The [acceptance catalogue](IMPLEMENTATION_PLAN.md#b3-acceptance-catalogue) describes the planned workflow. See [current progress](IMPLEMENTATION_PLAN.md#first-production-work--d1) for what runs today.

After publication a reader can inspect permitted data. An editor selects a customer and saves an order. When two sessions edit one customer, the second receives a conflict it can resolve explicitly. A dropped acknowledgement must be recoverable after restart. A caption change must be visible after publication without a UI rebuild.

## Acceptance and compatibility

Use the [replacement acceptance suite](controlled/annper-functional-specification.md#33-minimum-replacement-acceptance-suite), [quality requirements](controlled/annper-functional-specification.md#44-non-functional-requirements) and [defect dispositions](controlled/annper-functional-specification.md#31-legacy-defects-and-compatibility-decisions) together. Prototype demonstrations show interactions. Production approval requires real identity, data, recovery and provider evidence under the [migration gates](controlled/annper-migration-master.md). Changes to behavior belong in the controlled sources and their traceability process.

See the [user guide](USER_GUIDE.md) to try the prototype or the [technical design](TECHNICAL_DESIGN.md) for application boundaries and browser verification.
