# annper Document Control

**Version:** 0.44\
**Date:** 2026-12-27\
**Author:** Mark Ray-Smith — Cityline Ltd\
**Status:** Controlled working baseline\
**Scope:** Document authority, versions, evidence, traceability, and approvals

## 1. Authority and precedence

The five documents in `docs/controlled/` form the controlled baseline.
Working guides and generated artifacts have separate directories.
The following table defines the authority of each controlled source.

| Precedence | Artifact | Authority |
|---:|---|---|
| 1 | `annper-functional-specification.md` | Observable behavior, functional scope, compatibility, NFRs, and defect dispositions |
| 2 | `annper-modern-web-system-design.md` | Target architecture, implementation boundaries, and `WDES-*` requirements |
| 3 | `annper-migration-master.md` | Current position, governance, delivery sequence, decisions, risks, gates, and reference-baseline pointers |
| 4 | `annper-architecture-decisions.md` | Approved decision rationale, consequences, validation, and named approvals |
| 5 | `annper-document-control.md` | Document versions, precedence, change rules, and baseline approval |

The generated [requirements traceability matrix](../generated/annper-requirements-traceability.md)
maps controlled IDs to evidence, tests, phases, and current status. It derives
from the functional specification and design and cannot override either one.

An ADR governs one decision within the boundaries of the functional
specification and design. The migration master section 7 owns live decision
status and timing. A deliberate behavioral change requires:

1. an approved defect disposition or product decision;
2. an ADR when architecture or compatibility is affected;
3. regenerated traceability; and
4. new versions of every affected controlled document.

Desktop-bound behavior is governed by functional specification section 32.1,
D-017, and ADR-002. Superseded documents and expanded historical commentary
remain available in git history rather than in the live baseline.

## 2. Status vocabulary

| Status | Meaning |
|---|---|
| Working | Actively edited and not suitable as gate evidence |
| Controlled working baseline | Versioned and internally checked; final baseline approval remains outstanding |
| Approved baseline | The required owners accepted the scope and evidence |
| Generated controlled artifact | Deterministic output from controlled sources; never edited directly |
| Superseded | Replaced by a named later version and retained in git history |

“Controlled” does not mean that an authored application is complete. The
functional specification and migration-master gates define completeness.

## 3. Document register

| Document | Version/status | Owner | Required baseline approval |
|---|---|---|---|
| Functional specification | 0.27 / controlled working baseline | Product/domain owner | Product, legacy technical, security, test/quality |
| Modern web system design | 0.28 / controlled working baseline | Migration technical lead | Product, security, database, operations, UI/workflow, test/quality |
| Migration master | 0.46 / controlled working baseline | Migration technical lead | Product, security, database, operations, legacy technical, test/quality |
| Architecture decision records | 0.15 / controlled working baseline | Migration technical lead | Owners named by each ADR |
| Document control | 0.44 / controlled working baseline | Test/quality owner | Owners of linked evidence and tests |

### 3.1 Derived and working artifacts

| Artifact | Classification | Control rule |
|---|---|---|
| `../generated/annper-requirements-traceability.md` | Generated controlled artifact | Regenerate with `scripts/documentation/Build-ControlledArtifacts.ps1`; do not hand-edit |
| `../USER_GUIDE.md` | Working guide | Controlled documents govern if wording differs |
| `../../baseline/legacy-file-inventory.csv` | Generated evidence | Regenerate only from the reviewed source root |
| `../../baseline/legacy-source.sha256` | Generated evidence | Contents identify the reviewed snapshot |
| `../../baseline/legacy-source-manifest.sha256` | Generated evidence | Its SHA-256 identity is recorded below and in generated traceability |

## 4. Portable evidence-root convention

**Reviewed source-manifest SHA-256:** `fc29779b9588a41cb9da10c486f1f0b35ca2108baf50fb8892086587ee320027`

`LEGACY_SOURCE_ROOT` means the root of the read-only legacy GDFramework tree.
Functional-specification source paths resolve from
`${LEGACY_SOURCE_ROOT}/Docs`; the sibling GUI tree is
`${LEGACY_SOURCE_ROOT}/../GenData/AppGUI`.

Tools accept the evidence root only through that environment variable or an
explicit parameter. When it is unavailable, generation reuses the committed
checksum baseline and validation reports the source-path check as skipped. The
reviewed network location appears only in migration master section 9.1 as
evidence about the captured copy, never as a build dependency.

## 5. Version and change rules

- A clarification or link repair increments the document's working version.
- A behavior, disposition, architecture, or gate change also requires review
  by the owners of the affected authority.
- A materially changed approved scope requires a new major baseline.
- Each controlled header, this register, README current status, and the current
  change-history row must agree.
- Functional, NFR, defect, or design-verification changes require regeneration
  of `../generated/annper-requirements-traceability.md`.
- For a feature change, record the user-visible outcome in the functional
  specification and the interaction, failure and recovery paths in the system
  design. Link the change to stable IDs and reproducible tests in the same
  review. Separate observed prototype results from pending product decisions.
- Defect decisions remain in functional specification section 31 so generation
  cannot discard them.
- Superseded versions are not copied into the live documents. Git history is
  the detailed archive.

## 6. Current change history

This table records the current baseline lineage only. Earlier 0.x iteration
detail remains in git history, including the superseded design and plan drafts
last present at commit `bb1991a`.

| Date | Versions | Change | Approval state |
|---|---|---|---|
| 2026-10-10 | Functional 0.12; design 0.10; master 0.13; control 0.10 | Approved D-011 defect policy and all 38 dispositions, D-017 web reinterpretations, D-020 exclusions, D-005 sign-in, D-004/D-013 neutrality, D-022 application access, and D-023 Studio access through ADR-001..ADR-008 | Decisions approved; document baseline pending |
| 2026-10-11 | Design 0.11; master 0.14; control 0.11 | Clarified rollback of application roles/users and registered D-024 environment promotion | Controlled working baselines |
| 2026-10-12 | Functional 0.13; design 0.12; master 0.15; ADRs 0.1; control 0.12 | Reduced the master and document control to their governing purposes; separated condensed ADRs; moved the generated traceability matrix to its own artifact; corrected stale status and links; changed no product behavior or architecture decision | Controlled working baselines |
| 2026-11-24 | Functional 0.14; design 0.13; master 0.16; ADRs 0.2; control 0.13 | Renamed the product from GDFramework to annper (annper Workspace and annper Studio) and the controlled files to `annper-*.md`; restored this document, which the rename had removed; corrected the delivery phases that the generated traceability assigns to NFR, acceptance-scenario, and D-020-excluded rows to match the quality gates; changed no product behavior or architecture decision | Controlled working baselines |
| 2026-12-19 | Functional 0.15, design 0.13, master 0.17, ADRs 0.3, control 0.14 | Reverified the 300-file snapshot, proposed component references for D-009, resolved FR-TOOL-007 from source and proposed new risk review dates. | D-009 and baseline approvals pending |
| 2026-12-19 | Functional 0.16, design 0.14, master 0.18, ADRs 0.3, control 0.15 | Added web usability cases, documented conflict and release safeguards and compact layouts, clarified WDES-019 and linked prototype findings to tests. | Working changes pending owner review. D-015 approval model and Gate A remain open. |
| 2026-12-19 | Functional 0.17, design 0.15, master 0.19, ADRs 0.3, control 0.16 | Clarified accessible controls, keyboard and motion behavior and the prototype-only automatic demo. | Desktop screen-reader verification and owner approval pending. |
| 2026-12-19 | Functional 0.18, design 0.16, master 0.20, ADRs 0.3, control 0.17 | Replaced timed screen changes in the prototype demo with visible actions, result checks and manual playback. | Working baseline. Owner review and spoken feedback checks remain open. |
| 2026-12-19 | Functional 0.19, design 0.17, master 0.21, ADRs 0.3, control 0.18 | Made the automatic demo a browser journey over the normal interfaces. Retained the earlier HTML player for reference. | Working baseline. No change to publication authority. |
| 2026-12-19 | Functional 0.20, design 0.18, master 0.22, ADRs 0.3, control 0.19 | Expanded the live browser journey to 10 selectable topics and documented the coverage limits. | Working baseline. No new approvals. |
| 2026-12-20 | Functional 0.21, design 0.19, master 0.23, ADRs 0.4, control 0.20 | Separated controlled documents, generated traceability, working documents and review evidence. Updated links and script paths. | Working baseline. Approvals and gate decisions unchanged. |
| 2026-12-21 | Functional 0.21, design 0.20, master 0.24, ADRs 0.4, control 0.21 | Repaired working guide paths after documentation consolidation. | Working baseline. Decisions, gates and approvals unchanged. |
| 2026-12-21 | Functional 0.21, design 0.20, master 0.25, ADRs 0.5, control 0.22 | Reverified the 300-file manifest and source selections. Gate A passed and Phase 1 began. | Mark Raysmith approved D-009 through ADR-009 as Legacy technical owner. Whole-document baseline approvals remain pending. |
| 2026-12-21 | Functional 0.22, design 0.21, master 0.26, ADRs 0.5, control 0.23 | Reviewed 18 B1 requirements, recorded source evidence and specified acceptance cases for each. | 15 reconciled by review. Three product decisions and D-021 scope remain open. No new approvals. |
| 2026-12-21 | Functional 0.23, design 0.22, master 0.27, ADRs 0.6, control 0.24 | Closed B1 with rules for multiple matches, active dataset exports and host configuration. | Mark Raysmith approved D-025 through ADR-010 as Product/domain owner. Gate B and whole-document approvals remain open. |
| 2026-12-21 | Functional 0.24, design 0.23, master 0.28, ADRs 0.7, control 0.25 | Closed B2 with Operations Hub, its owner, first screens and the write and extension boundaries in ADR-011. | Mark Raysmith approved D-026 and the scoped D-021 and D-019 decisions. B3 and Gate B await approval. |
| 2026-12-21 | Functional 0.25, design 0.23, master 0.29, ADRs 0.7, control 0.26 | Completed B3, passed Gate B and entered Phase 2. | Mark Raysmith approved the Operations Hub catalogue, 14 scenarios and `ops-b3.1` fixtures. Baseline and Gate C approvals remain separate. |
| 2026-12-23 | Functional 0.25, design 0.24, master 0.30, ADRs 0.8, control 0.27 | Selected Java 25, Quarkus, Unify's UI stack and PostgreSQL. Moved the production foundation ahead of the Gate C review. | Mark Raysmith approved D-001 and D-008 through ADR-012, and the first D-004 and D-013 selection through ADR-013. PostgreSQL qualification, Gate C and whole-document approvals remain open. |
| 2026-12-23 | Functional 0.26, design 0.25, master 0.31, ADRs 0.9, control 0.28 | Limited the first release to desktop and laptop displays. Removed the compact layout and amended acceptance case 13. NFR-UI-001 is unchanged. | Mark Raysmith approved D-027 through ADR-014 as Product/domain owner and UI/workflow owner. Gate C and whole-document approvals remain open. |
| 2026-12-23 | Functional 0.26, design 0.25, master 0.32, ADRs 0.9, control 0.29 | Recorded the production project structure, the first step of D1. | Working baseline. No new approvals. Gate C remains open. |
| 2026-12-23 | Functional 0.27, design 0.26, master 0.33, ADRs 0.9, control 0.30 | Reworded build and test passages. NFR-BUILD-001 is verified by a clean-build test. | Working baseline. The requirement is unchanged. No new approvals. Gate C remains open. |
| 2026-12-23 | Functional 0.27, design 0.26, master 0.34, ADRs 0.9, control 0.31 | Recorded the web server and worker, the second step of D1. | Working baseline. No new approvals. Gate C remains open. |
| 2026-12-23 | Functional 0.27, design 0.26, master 0.35, ADRs 0.9, control 0.32 | Recorded the platform database, the third step of D1. | Working baseline. No new approvals. PostgreSQL qualification and Gate C remain open. |
| 2026-12-23 | Functional 0.27, design 0.26, master 0.35, ADRs 0.10, control 0.33 | Amended the ADR-012 build layout to group business areas and adapters by Java package in six production modules. | Working baseline. No new approvals. Gate C remains open. |
| 2026-12-24 | Functional 0.27, design 0.26, master 0.36, ADRs 0.10, control 0.34 | Recorded D1 step 4 and the PostgreSQL business provider tests against disposable tables. | Working baseline. No new approvals. D-010, PostgreSQL qualification and Gate C remain open. |
| 2026-12-24 | Functional 0.27, design 0.26, master 0.37, ADRs 0.10, control 0.35 | Recorded D1 step 5, the first versioned API contract and generated client types. | Working baseline. No new approvals. D-007 and Gate C remain open. |
| 2026-12-24 | Functional 0.27, design 0.26, master 0.38, ADRs 0.10, control 0.36 | Recorded D1 step 6, the shared controls, empty Workspace and Studio shells and packaged browser checks. | Working baseline. No new approvals. R-009 and Gate C remain open. |
| 2026-12-24 | Functional 0.27, design 0.26, master 0.39, ADRs 0.10, control 0.37 | Recorded D1 step 7, the repeat builds, deployment and compatible software rollback in an isolated test environment. | Working baseline. No new approvals. PostgreSQL qualification and Gate C remain open. |
| 2026-12-24 | Functional 0.27, design 0.27, master 0.40, ADRs 0.11, control 0.38 | Reviewed Gate C, recorded first-slice defaults and deferrals, proposed the provider outcome strategy and linked D1 evidence to traceability. | Mark Raysmith approved ADR-015 through ADR-020 for the first slice. ADR-021, PostgreSQL qualification, Gate C and baseline approval remain pending. |
| 2026-12-26 | Functional 0.27, design 0.27, master 0.41, ADRs 0.11, control 0.39 | [Gate C follow-up](../reviews/2026-12-26-gate-c.md) records two removed advisories, the isolated suite patch trial and fixture key checks. | No new approvals. Gate C remains open. |
| 2026-12-26 | Functional 0.27, design 0.27, master 0.42, ADRs 0.12, control 0.40 | Added independent platform counts, verified rollback and tested the Operations Hub connection policy. | Mark Raysmith approved ADR-022 and qualified both PostgreSQL 19.0 adapters for D1 under ADR-013 and ADR-021 subject to the successful rehearsal. Gate C and production approval remain open. |
| 2026-12-27 | Functional 0.27, design 0.28, master 0.43, ADRs 0.13, control 0.41 | [Readiness review](../reviews/2026-12-27-gate-c.md) covers the coordinated UI upgrade, contract versions and security and operations boundaries. | Mark Raysmith approved ADR-023 for Operations Hub. Gate C and production approval remain open. |
| 2026-12-27 | Functional 0.27, design 0.28, master 0.44, ADRs 0.13, control 0.42 | Recorded [Gate C](annper-migration-master.md#gate-c--architecture-approved) after the upgraded release passed verification. | Mark Raysmith accepted the Operations Hub Phase 3 plan and approved Gate C. Production and baseline approval remain open. |
| 2026-12-27 | Functional 0.27, design 0.28, master 0.45, ADRs 0.14, control 0.43 | Recorded [API 1.1.0 verification](../reviews/2026-12-27-published-access.md#verification) under ADR-023. | Mark Raysmith renewed approval for the Operations Hub session read on successful verification. No business records, writes or production approval. |
| 2026-12-27 | Functional 0.27, design 0.28, master 0.46, ADRs 0.15, control 0.44 | Recorded [Operations Hub verification](../reviews/2026-12-27-operations.md#verification) under ADR-023. | Mark Raysmith approved API 1.2.0 and metadata schema and compiler 1.1.0 on successful verification. Production deployment remains excluded. |

## 7. Approval record

| Role | Name | Baseline decision | Date |
|---|---|---|---|
| Product/domain owner | Mark Raysmith | Pending | — |
| Legacy technical owner | Mark Raysmith | Pending | — |
| Migration technical lead | Mark Raysmith | Pending | — |
| Database owner | Mark Raysmith | Pending | — |
| Security owner | Mark Raysmith | Pending | — |
| Operations owner | Mark Raysmith | Pending | — |
| Test/quality owner | Mark Raysmith | Pending | — |
| UI/workflow owner | Mark Raysmith | Pending | — |

This table covers the five controlled documents as a baseline. Individual
decisions retain their own approval records in the ADRs and functional
specification sections 31 and 32.1. The 21 December 2026 decisions cover
[source selection](annper-architecture-decisions.md#adr-009--canonical-reference-source-by-component),
[Phase 1 behavior](annper-architecture-decisions.md#adr-010--phase-1-behavior-decisions)
and [Operations Hub scope](annper-architecture-decisions.md#adr-011--operations-hub-scope).
The 23 December 2026 decisions cover
[production technology](annper-architecture-decisions.md#adr-012--production-technology-and-start-of-production-code),
[the first database](annper-architecture-decisions.md#adr-013--postgresql-as-the-first-database)
and [the display scope](annper-architecture-decisions.md#adr-014--desktop-and-laptop-layout-for-the-first-release).
On 24 December 2026 Mark Raysmith approved the six first-slice defaults
and deferrals in [ADR-015 through ADR-020](annper-architecture-decisions.md#adr-015--service-transport).
On 26 December 2026 Mark Raysmith approved [D-010 for Operations Hub](annper-architecture-decisions.md#adr-022--operations-hub-connection-policy)
and approved D1 qualification of the PostgreSQL store and provider subject to
a successful rehearsal with [independent receipt checks](annper-architecture-decisions.md#adr-021--postgresql-business-write-evidence).
The [rehearsal](../reviews/2026-12-26-gate-c.md#platform-v2) met that condition.
On 27 December 2026 Mark Raysmith approved [ADR-023](annper-architecture-decisions.md#adr-023--first-slice-contracts-and-boundaries)
for the Operations Hub contract versions and security and operations boundaries.
On the same date Mark Raysmith accepted the [Operations Hub plan](../reviews/2026-12-27-gate-c.md)
as product, security, database, UI/workflow, operations and test owner and
approved Gate C as migration technical lead. This leaves the baseline
decisions above and production promotion open.
