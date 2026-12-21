# annper production implementation plan

**19 December 2026 · Working proposal for owner review · Phase 0**

Build a metadata-driven platform in which a configurator can publish an application in Studio and a permitted user can work with that exact version in Workspace. Prove this first with **Order register and Customer records in Operations Hub**. The first demonstration should start with an empty platform store and end with a saved change that survives a restart, a refused request, and a successful configuration rollback.

**Start now with the Gate A evidence review.** The legacy technical owner has yet to approve [ADR-009](../controlled/annper-architecture-decisions.md#adr-009--canonical-reference-source-by-component). The application and slice need Gate B confirmation. Production scaffolding waits for Gate C. This plan grants no approvals, selects no technology and makes no calendar commitment.

[First slice backlog and acceptance cases](PLAN-2026-12-19-first-production-slice.md) · [Quality gates](../controlled/annper-migration-master.md#5-quality-gates) · [Decision register](../controlled/annper-migration-master.md#7-decision-register) · [Traceability](../generated/annper-requirements-traceability.md)

## 1. Scope and delivery route

Use the [functional specification](../controlled/annper-functional-specification.md) 0.20 for behavior, the [web design](../controlled/annper-modern-web-system-design.md) 0.18 for boundaries, and the [delivery plan](../controlled/annper-migration-master.md) 0.22 for sequence and gates. Follow [document control](../controlled/annper-document-control.md) for precedence and approvals. The work packages below organize delivery. The linked gates remain the authority for exits.

| Phase | Work packages in dependency order | Evidence handed forward | Accountable lead |
|---|---|---|---|
| 0 · A | A1 verify evidence → A2 decide lineage | Recorded canonical references and Gate A outcome | Legacy technical owner |
| 1 · B | B1 resolve behavior → B2 confirm scope → B3 catalogue and fixtures | Approved application definition and expected outcomes | Product/domain owner |
| 2 · C | C1 contracts and risks → C2 working spike → C3 qualification and decisions | Reproducible build, measured options and approved boundaries | Migration technical lead |
| 3 · D | D1–D9 in the [slice backlog](PLAN-2026-12-19-first-production-slice.md) | Deployed, observable, recoverable two-screen application | Migration technical lead |
| 4 · E | E1–E9 below | Complete generic platform and authored applications, qualified adapters | Product/domain and technical leads |
| 5 · F | F1 rehearse → F2 authorize and promote → F3 observe | Release record, tested recovery and support ownership | Operations owner |

The [owner register](../controlled/annper-document-control.md#7-approval-record) currently names Mark Raysmith across eight responsibilities. Record decisions in the relevant capacity. Provision distinct people for independent reviews, Studio grants and release assurance. Assign component and on-call owners before their work goes live. After Gate B, estimate each package with the assigned team, include provider and environment lead times, and schedule the dependency chain including the availability observation period.

There is no deployed legacy service, data estate or consumer to migrate. Keep the checksummed reference read-only. Exclude legacy builds, desktop interoperability, parallel routing, aggregation, the Limit Server and PLM. The sample limit check uses a normal action under design §8.3. Keep it separate from the excluded specialist processing.

## 2. First work queue

### Phase 0 · Establish the reference

- [ ] **A1 — Legacy technical owner and test owner.** Retrieve the reviewed snapshot through `LEGACY_SOURCE_ROOT`. Verify the 300 inventory entries and SHA-256 values against the committed manifest, then review [component and dependency pointers](../controlled/annper-migration-master.md#10-reference-catalog-pointers). Record the manifest identity, date, reviewer, mismatches and validation output. A skipped source check leaves this verification outstanding.
- [ ] **A2 — Legacy technical owner.** Review the project selections and exceptions in ADR-009, particularly the parameter projection, inactive connection, service result and startup helper. Record acceptance or corrections under D-009. The technical lead records the Gate A outcome against master §5. Carry the independent display-capability cases, DEF-018 and the inactive-connection case into characterization.
- [ ] **Review risks with their owners.** Start with R-001, R-002, R-006, R-016 and R-019. Record who can reproduce the evidence and how a changed reference reopens the decision. Use the [existing risk register](../controlled/annper-migration-master.md#6-risk-register) for status and review dates.

### Phase 1 · Decide behavior before estimating delivery

**B1 — Product, legacy and test owners.** Resolve all 18 marked rows below by source reading or a recorded product decision. Capture the evidence, chosen outcome, counterexample, owner, date and corresponding `AT-<ID>`. Retain the 38 approved defect dispositions and D-017 decisions. Preserve historical evidence where a web equivalent is already decided.

| Rows to resolve | Fixture or decision to produce |
|---|---|
| FR-SPLASH-003, FR-CMD-006 | Custom and missing branding, startup input precedence and conflicting settings |
| FR-SEC-006, FR-NAV-USER-008 | Multiple roles with an explicit screen override, shortcut ownership and deterministic order |
| FR-WIN-005, FR-WIN-010, FR-LOOKUP-006, FR-LOOKUP-009 | Apply D-017 to window movement, settle multi-selection keys and captions, delimiter handling and calendar cancellation |
| FR-DC-004, FR-JOIN-006, FR-UPDATE-003 | Record dual-write scope, multiple-match join behavior and stale timestamp outcomes separately |
| FR-CUSTOM-006, FR-SHELL-TB-005, FR-EXCEL-002 | Card options, eligible open screens, active row sets and workbook contents |
| FR-LOG-007, FR-SYSMSG-001, FR-CONN-004 | Logging fallback without recursion, zero polling interval, safe reconnect after timeout |
| FR-PLM-007 | Resolve the historical criteria and validation claim by screen/control family while retaining D-020 exclusion |

**B2 — Product and database owners.** Confirm the application owner, Operations Hub scope, the two screens and whether Risk & Controls ships or remains a second application fixture. Decide D-021 scope explicitly. The proposed slice uses single-target writes. Keep dual-source definitions blocked pending approval and proof. Triage D-019 extension contracts individually and record which must be retained or retired before their implementation. Settle D-010 per application before physical database design.

**B3 — Configurator, database, security and test owners.** Review the [sample catalogue](../../prototype/config/studio-metadata.js), [runtime examples](../../prototype/config/workspace-sample.js) and [fixtures](../../prototype/config/studio-fixtures.js). Produce the application catalogue in [specification §34.2](../controlled/annper-functional-specification.md#342-specification-per-authored-application) with stable IDs, owners, field and command semantics, object dependencies, policies, reports, messages, data classification and tests. Record synthetic subjects, rows, expected values and adverse cases in versioned fixtures. Approve the catalogue and fixtures at Gate B. Instantiate them through the production authoring path in Phase 3.

## 3. Foundation and architecture decisions

**C1 — Specify the boundaries.** Version the following contracts together. Record inputs, outputs, limits, failures, cancellation, authorization, compatibility and telemetry for each. Use [design §§6–15](../controlled/annper-modern-web-system-design.md#6-target-architecture) and the [candidate API](../controlled/annper-modern-web-system-design.md#13-service-contracts) as the starting point. The rows identify responsibilities that can share a deployment.

| Boundary | Deliverable and dependency rule | Lead |
|---|---|---|
| Browser and components | Workspace shell, Studio, accessible control registry, command bus, per-tab state and typed client. Workspace consumes authorized compiled view models. | UI/workflow |
| Edge, Session service and Policy engine | OIDC server session, application selection, current authorization, revocation, request protection and audit context shared across instances | Security |
| Administration service and Metadata compiler | Revisioned drafts, deterministic validation, preview, review, publication, compatibility and rollback. Keep authoring input isolated from runtime execution. | Technical |
| Metadata runtime and Definition service | Immutable bundles, private policy-filtered responses, version admission and cache invalidation | Technical |
| Query, Change and Action services | Typed data, validation, transaction plans, operation status and durable effects. Only registered adapters touch data sources. | Database and technical |
| Platform store and application providers | Separate adapter contracts, schema migrations and conformance suites. Keep engine SQL and driver types inside adapters. | Database |
| Preference, Message, Report and export services and workers | Scoped preferences, notifications, durable jobs, leases, authorized files, expiry and cleanup | Technical and operations |
| Operations and support | Correlation, redaction, audit, readiness, deployment, backup, recovery and service indicators | Operations |

**C2 — Prove the choices.** Build a disposable, reproducible spike after Gate B. Compare candidate combinations with the same metadata-driven order grid and customer form, lookup, toolbar, navigation, splitter, error path, secured query and change, tracing and real target provider. Include tree, dialog and chart accessibility probes. Record cold/warm timing, memory, input responsiveness, keyboard and screen-reader results, provider cleanup, support lifecycle and operating cost. Publish the scored comparison, failures and rejected options with the ADRs. Use design §32 and the §44 profiles below.

**C3 — Qualify and record decisions.** The technical lead coordinates the following decision evidence.

| Decision owner | Record before relying on the choice |
|---|---|
| UI/workflow · D-001, D-016 | Framework and design system, supported browser/OS/assistive technology versions, enterprise policies, zoom and downloads. Retain online-only behavior unless changed by ADR. |
| Technical · D-008, D-002, D-007 | Runtime, supported toolchain, pinned build image, versioned schemas, dataset precision and paging, streaming, channel reconnect and polling fallback |
| Database and technical · D-004, D-013, D-021 | First provider and first platform engine qualified separately. Prove type fidelity, transaction outcomes, locking, cleanup, recovery and store migration. Identify a second store engine for E9. Qualify any admitted slice write pair. |
| Operations · D-003, D-014 | Hosting and network boundaries, secrets, cost, recovery, queue/cache/file requirements. Evaluate a transactional outbox and poller with bounded local caches for the slice. |
| Product and security · D-015, D-005 | Independent review areas, grants, reasons and expiration. Retain approved interactive OIDC. Resolve automated identity before the first automated client contract. |

D-001, D-008 and both first qualifications require decisions at C. For D-002, D-003, D-007, D-014, D-015 approval model and D-016, record an approved choice or an explicit safe deferral with owner, constraints and revisit point. Preserve maker/checker separation and all security boundaries during any deferral.

**Resolve the foundation sequencing at the Gate C review.** Master §§1.1 and 8 hold production scaffolding until C, while §§4–5 and design §35 require a clean build and foundation evidence. Use the Phase 2 spike to demonstrate a clean checkout, generated contracts, pinned CI, scans, packaging and disposable integration fixtures. Have the technical lead record whether this satisfies C or reconcile the wording before closure. Establish the production skeleton after C and verify all [implementation readiness conditions](../controlled/annper-modern-web-system-design.md#35-definition-of-implementation-ready) before feature delivery.

## 4. Build from the mockups

Deliver [D1–D9](PLAN-2026-12-19-first-production-slice.md) first. Preserve the [Workspace](../../prototype/annper-web-mockup.html) and [Studio](../../prototype/annper-admin-mockup.html) layouts as review references. Use separate production components and services. Keep the sample identity switcher, simulated failures, browser-held authority, example routes and in-memory service outside production artifacts.

### Workspace delivery map

| Screen and family | Dependencies and observable result | Starting evidence |
|---|---|---|
| Order register · grid | D4–D7. Scoped orders, customer and product lookups, filters, saved layouts, edits, conflict and retry. E1 adds changed-cell behavior. E7 completes output. | W3, W9, W11, W13 |
| Customer records · field | D4–D7. Customer navigation, employee lookup, typed validation, record recovery and authorized changes. | W4, W12 |
| Inventory by product · master-detail | E5. Products select stock by master ID. Protect dirty lines, validate every row and save atomically. Add separate parent/child CRUD fixtures beyond the update-only example. | W4, W7, W12 |
| Regional hierarchy · tree/detail | E5. Expand, find by typing, follow the selected key, preserve expansion and refresh detail. | W4, W12 |
| Customer products · junction | E5. Compare eligible and assigned products, reject duplicates, enforce separate add/remove rights and persist the set atomically. | W4, W12 |
| Sales performance · chart | E5 and E7. Bind period and year to sales summary, reconcile chart with accessible table and exported values. | W5 |
| Repricing action · action | E6. Validate rate, region, effective date and reason, confirm once, expose progress, cancellation and reconciled outcome. | W5 |
| Risk register · grid | E4–E5. Reuse the renderer with risk-specific fields and permissions. Verify isolation across application switches. | W6, W10 |
| Run limit check · action | E6. Exercise the ordinary action contract with passing and breach results if confirmed at B. | W6 |

### Studio delivery map

| Destinations | Minimum production path for D | Extension for E |
|---|---|---|
| All applications, Overview, Application, Navigation | Create an isolated application, shell and ordered navigation. Show current draft and readiness. | Multiple independent version lines, lifecycle and impact across the catalogue |
| Screen designer, DataClasses, Connections, Value lists | Author the two screens, bindings, controls, commands, queries and logical connections. Preview with bounded nonproduction data. | Every family, parameter and supported provider, safe import/export, undo/redo, dependency-aware editing |
| Application roles, Application users | Author grants, overrides, row scope and field policy in the draft. Publish to activate. | Full role simulation, effective access and lifecycle tests per application |
| Validation, Impact analysis, Versions & publish, Audit history | Exact diagnostics, dependencies, difference report, warning decisions, approvals, explicit activation, audit, rollback and withdrawal | Scheduling, rechecks at activation, clone, comparison, retirement and audit filtering/export |
| Studio users, Studio roles | Live grant, independent approval, revocation and bootstrap rules separate from applications | Complete administration history, pending proposal management and support workflows |
| Reports & export, System | Register slice output dependencies and environment-owned settings. Restrict unfinished commands. | Full report design, system messages, operational settings and output controls |

Use S1–S8 and the combined Workspace/Studio journey in [the browser test design](../design/TEST-DESIGN-2026-12-13-browser-tests.md). Require the new cross-service test to prove a Studio publication actually changes Workspace. The existing files only demonstrate aligned sample data.

## 5. Complete the platform after Gate D

Follow master §4 in order. Extend the same renderer, compiler, policy engine and provider interfaces at each increment. Test and deploy each increment in isolation before adding dependencies.

| Package | Owner and production increment | Acceptance evidence |
|---|---|---|
| E1 | Technical and UI. Settle D-018, finish types, localization, format tokens, parameters, server/local criteria, joins, caching and changed-cell updates. | FR-ACC-009, 010, 012, 013, 015. Exercise two source types, duplicates and reordered rows. |
| E2 | Database. Complete mutation variants, generated keys, parent/child ordering, logical delete, stored procedure counts and admitted dual writes. | FR-ACC-011, 018 and WDES-024. Prove each admitted pair under failure or reject its definitions. |
| E3 | Technical and product. Complete Studio editors, publication lifecycle and audit. | WDES-001, 007, 019, 022. Prove stale drafts and revoked approvers cannot activate scheduled work. |
| E4 | Security and UI. Complete application switching, role combinations, session termination, preference compatibility, messages and fault isolation. | FR-ACC-001–004, 008, 016–018. Include redirected startup, future messages, all six types and failed log sinks. |
| E5 | UI and database. Complete remaining renderers and control contracts, including action form presentation. | FR-ACC-005–007. Cover every applicable control state and family, including types absent from the sample. |
| E6 | Database and technical. Connect procedures and registered actions to typed execution and durable jobs where needed. | WDES-004, 005, 009, 020–021. Verify progress, duplicate requests, cancellation boundaries and recovery. |
| E7 | Operations and UI. Finish report jobs, cross-tabs, charts, export all, print, secure download and expiry. | FR-ACC-014. Inspect actual workbook sheets, cells and types, rendered print output, cancelled jobs and access after revocation. |
| E8 | Integration owner. Deliver only approved XML sources and D-019 adapters. | WDES-011, 016. Verify real serialization, transport, parsing, failure isolation and cleanup. Record explicit exclusions. |
| E9 | Database and test. Qualify additional providers and run the identical platform-store suite on a second engine. Reconcile every catalogue entry. | WDES-025, NFR-REL-002, all applicable FR-ACC-001–018 and the Gate E load report. |

Qualify a prerequisite provider before its first consumer, including the second source for joins. Read joins and atomic dual writes have different approval and test requirements.

## 6. Verification and release

**Evidence per item.** Start with the 546 rows in the [generated matrix](../generated/annper-requirements-traceability.md). Record the applicable FR, DEF, NFR and WDES IDs, `AT-<ID>`, fixture, executable test, build, configuration digest, environment, provider versions, observed result, evidence link and reviewer. Track gaps and exclusions explicitly. Update the controlled sources and generator when required, then regenerate the matrix with `scripts/documentation/Build-ControlledArtifacts.ps1 -SkipBaseline`. Keep historical prototype results separate.

**Proposed CI sequence.** On every change, verify contracts, compilation, policy, component behavior, documentation, dependency boundaries and scans. In integration, run the selected store and provider with disposable schemas, the real application APIs, browser workflows and failure injection. For a release candidate, run the full provider matrix, soak, load, accessibility, deployment and recovery suites against the same immutable artifacts. Follow [design §29](../controlled/annper-modern-web-system-design.md#29-testing-and-quality-strategy) and [contribution rules](../../CONTRIBUTING.md). Require actual adapter traffic and cleanup evidence. A skipped required test leaves an evidence gap.

| Measurement | Acceptance experiment from [specification §44](../controlled/annper-functional-specification.md#44-non-functional-requirements) |
|---|---|
| Read and render | 10,000 rows × 100 columns. Record topology and separate cold/warm results. Server p95 ≤2 s, p99 ≤5 s. First usable screen ≤3 s after response. Check input during work exceeding 500 ms. |
| Write and load | Up to 100 changes per atomic set, p95 ≤2 s, zero partial commits. Maintain targets at 50 active sessions, 80% reads and 20% changes, under 1% unexpected failures and zero cross-scope disclosures. |
| Output and cleanup | 100,000 × 100 export within 60 s and ≤1 GB above idle. Measure handles, files and connections over 1,000 cancellations, failures and timeouts with no sustained growth. |
| Accessibility and locale | All supported combinations at 1366×768 and 1920×1080 with 100%, 125%, 150% and 200% scaling. Record keyboard, focus, forced colors, reduced motion, screen-reader speech and WCAG 2.2 AA-equivalent audit separately. No critical or serious issue. Verify Unicode and locale/time-zone round trips. |
| Recovery and operations | Restart ≤5 minutes. Prove platform-state RTO 4 hours and RPO 15 minutes by restore. Record application database policy separately. Measure 99.9% monthly availability excluding approved maintenance. |

**F1 — Rehearse.** Operations maintains separate development, automated integration, test, staging and production environments. Promote immutable versioned packages. Rehearse schema migration, configuration validation, health checks, staged deployment, rollback, restore and secret rotation. Security commissions independent penetration testing and closes all high and critical findings. Test owners assemble FR-ACC-019 evidence.

**F2 — Authorize promotion.** Resolve D-024 before the first production promotion, including subject mapping, user-list scope, approval and audit across environments. Review artifact compatibility, backup, named release authority and stop conditions. Block release on unresolved gate failures. If readiness, access isolation or data integrity fails during rollout, stop admission to affected work, reconcile in-flight changes, revert the platform or reactivate the known-good application as appropriate, and recheck access. Rehearse forward recovery for irreversible schema changes.

**F3 — Operate and close.** Assign on-call coverage and exercise the [runbooks in design §30](../controlled/annper-modern-web-system-design.md#30-operational-model). Monitor usable screen loads, provider failures, authorization, unknown outcomes, invalidation backlog, jobs, browser errors and publication health. Set owners for alert thresholds, data retention, deletion and incident review. Agree how initial promotion is authorized and the subsequent monthly observation is recorded before release. Keep Gate F evidence open until the required production observation exists or a controlled exception is approved. Record the owner, reason, risk, compensating control and expiry of any permitted exception.
