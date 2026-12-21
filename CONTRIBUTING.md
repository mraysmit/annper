# Contributing to annper

## Where files belong

Keep the project overview, contributing guide and Windows launcher at the root.
Use the [repository map](README.md#repository-map) when adding files.
Keep the five controlled sources in `docs/controlled/` and generated traceability
in `docs/generated/`. Place dated working documents under `docs/plans/`,
`docs/design/`, `docs/tasks/` or `docs/handover/` according to purpose.
Put guides in `docs/guides/` and keep each review and its evidence together
under `docs/reviews/YYYY-MM-DD-topic/`.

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
  path, keyboard and compact layouts where applicable, failure and recovery.
  Link findings to the affected IDs, test journeys and observed results.
  Record pending decisions separately from completed prototype checks.
- Requirement/test/evidence status is updated.
- Security, compatibility, operations, and rollback effects are recorded.
- Generated rows are regenerated rather than hand-edited.
