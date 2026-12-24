# Contributing to annper

## Where files belong

Keep the project overview, contributing guide and Windows launcher at the root.
Use the [repository map](README.md#repository-map) when adding files.
Keep the five controlled sources in `docs/controlled/` and generated traceability
in `docs/generated/`. Maintain the four working documents and keep superseded
guides and handovers in `docs/archive/YYYY-MM-DD/` using the archive date.
Link each archived document to its replacement, repair relative links and
update the [archive index](README.md#document-archive). Keep each dated review
and its supporting evidence together under `docs/reviews/YYYY-MM-DD-topic/`.

Put production Java code in the module under `server/` that owns it, and production
UI code in `ui/`. The [implementation plan](docs/IMPLEMENTATION_PLAN.md#2-java-core-and-processing)
lists what each package may use. Add business areas as packages in `server/core`
and integrations as packages in `server/adapters`. When adding a boundary or
changing a dependency rule, update the plan and
[ModuleRules.java](server/host/src/test/java/dev/mars/annper/architecture/ModuleRules.java)
together. The UI rules are in [boundaries.mjs](ui/scripts/boundaries.mjs).

Change the platform database only by adding a
[migration](server/adapters/src/main/resources/db/platform/) and its
[undo script](server/adapters/src/main/resources/db/platform-undo/).
Do not edit a migration that a deployed database has already run. Put a test that
every database engine must pass in the
[store conformance suite](server/adapters/src/test/java/dev/mars/annper/adapter/store/conformance/).

Use `scripts/documentation/` for generation and validation. Reference contracts
live in `tests/contracts/`, shared fixtures in `tests/fixtures/` and browser
journeys in `tests/browser/`. Keep experiment-specific code and tests together
under `spikes/`. Write document links relative to their file and show commands
from the repository root unless a section specifies a different directory.

The [reference inventory](tests/fixtures/reference-inventory.json) records the
paths, line counts and normalized SHA-256 digests of the reference files.
After reviewing an intentional change to that file set, run
`node scripts/documentation/Build-ReferenceInventory.mjs --write` with Node 24
and review the fixture diff. The generator leaves historical review tables,
configuration digests and legacy checksums untouched. The modularity suite
checks the fixture without rewriting it.

## API contract changes

The [Java API](server/host/src/main/java/dev/mars/annper/api/) defines the contract.
The UI builds before the host, so it uses the [checked-in OpenAPI document](server/host/src/main/openapi/openapi.json)
as its input. Maven generates TypeScript in `ui/target/generated/` and tests the shared
client against the packaged host.

1. Run `mvn -T 1C package -DskipTests` to generate `server/host/target/contract/openapi.json`.
2. Review its diff against `server/host/src/main/openapi/openapi.json`. Record the
   compatibility or migration decision and retain tests for supported clients.
3. For an intentional change, update the checked-in document from the generated JSON.
   Run `mvn -T 1C clean verify` with Docker. The Java-only shortcut skips the live
   TypeScript check.

## Documentation-first workflow

1. Start from the controlled hierarchy in `docs/controlled/annper-document-control.md`. The
   controlled set is the five documents named there. Working guides may
   summarize them but are non-normative.
2. Link behavior changes to functional requirement IDs (`FR-*`, `NFR-*`) and
   acceptance-test IDs (`AT-<ID>`).
3. Record legacy defect decisions as `Preserve`, `Fix`, or `Retire` in the
   `Decision`, `Approvers`, and `Approval date` columns of the functional
   specification section 31; never silently copy or correct behavior.
   Desktop-bound behaviors that cannot be carried into the browser go in
   section 32.1 under decision D-017.
4. Record architecture/security/compatibility decisions in
   `annper-architecture-decisions.md` and link them from the migration master
   section 7 register.
5. Regenerate `docs/generated/annper-requirements-traceability.md` with
   `scripts/documentation/Build-ControlledArtifacts.ps1` after any change to `FR-*`, `NFR-*`,
   `DEF-*`, or `WDES-*` rows. Regenerate the checksum baseline only with
   `LEGACY_SOURCE_ROOT` set to the reviewed legacy tree.
6. Run `scripts/documentation/Test-Documentation.ps1` before review.

## Change requirements

- Do not modify, build, or run the legacy reference tree.
- Do not commit secrets, access tokens, passwords, or unredacted connection
  strings.
- Do not introduce machine-specific or share-specific paths in documents or
  build logic; use `LEGACY_SOURCE_ROOT` for legacy evidence. The single
  exception is the reviewed-location record in `annper-migration-master.md`
  section 9.1, which is evidence about the reviewed copy and is the only
  line the validator exempts.
- Preserve stable requirement, risk, decision, evidence, component, dependency,
  NFR, and design-verification identifiers.
- Update the current change history in `docs/controlled/annper-document-control.md`
  section 6 and the document's own header when normative behavior, scope,
  architecture, or gate logic changes.
- Tests must exercise observable behavior with real implementations,
  protocol-level fixtures, integration environments, or purpose-built fakes at
  protocol boundaries. Mocking frameworks are prohibited.

## Review checklist

- `scripts/documentation/Test-Documentation.ps1` passes (tables, links and anchors, ID
  uniqueness, traceability coverage, NFR/decision linkage, manifest
  identity, no machine paths).
- Source paths and line references resolve against the captured baseline when
  the legacy tree is reachable.
- For each changed feature, update the functional specification and the
  relevant system design sections in the same review. Describe the normal
  path, keyboard use and 200% zoom where applicable, failure and recovery.
  Link findings to the affected IDs, test journeys and observed results.
  Record pending decisions separately from completed prototype checks.
- Requirement/test/evidence status is updated.
- Security, compatibility, operations, and rollback effects are recorded.
- Generated rows are regenerated rather than hand-edited.
