# annper Architecture Decision Records

**Version:** 0.15\
**Date:** 2026-12-27\
**Author:** Mark Ray-Smith — Cityline Ltd\
**Status:** Controlled working baseline\
**Scope:** Architecture, security, and compatibility decisions

## 1. Authority and record format

This document contains the durable rationale and approval evidence for
architecture, security, and compatibility decisions. [Migration master
section 7](annper-migration-master.md#7-decision-register) owns live status,
delivery timing, and open decisions. An ADR cannot silently override the
functional specification or modern system design. Document versions and
approvals are governed by [document control](annper-document-control.md).

A new record must state its status, date, owner, decision-register ID, affected
requirements, context, decision, consequences, validation or reversal path,
and named approvals. Superseded decisions remain as compact tombstones when a
later ADR contains the governing rationale.

## 2. Record index

| Record | Decision | Status | Date |
|---|---|---|---|
| [ADR-001](#adr-001--legacy-defect-disposition-policy) | D-011 legacy defect disposition policy | Approved | 2026-10-10 |
| [ADR-002](#adr-002--desktop-bound-behavior-and-legacy-control-scope) | D-017 desktop-bound behavior and legacy control scope | Approved | 2026-10-10 |
| [ADR-003](#adr-003--plm-aggregation-and-limit-processing-out-of-scope) | D-020 specialist component scope | Approved | 2026-10-10 |
| [ADR-004](#adr-004--openid-connect-sign-in-with-a-server-side-session) | D-005 authentication and session | Approved | 2026-10-10 |
| [ADR-005](#adr-005--engine-agnostic-platform-store-and-configurable-providers) | D-004 and D-013 provider and store neutrality | Approved | 2026-10-10 |
| [ADR-006](#adr-006--live-user-administration-outside-publication) | Earlier D-022 user-administration model | Superseded by ADR-008 | 2026-10-10 |
| [ADR-007](#adr-007--administrative-roles-granted-in-the-authoring-tool) | D-023 Studio access | Approved | 2026-10-10 |
| [ADR-008](#adr-008--roles-and-users-belong-to-each-application-configuration) | Revised D-022 application-access model | Approved | 2026-10-10 |
| [ADR-009](#adr-009--canonical-reference-source-by-component) | D-009 reference source by component | Approved | 2026-12-21 |
| [ADR-010](#adr-010--phase-1-behavior-decisions) | D-025 join matches, export scope and host configuration | Approved | 2026-12-21 |
| [ADR-011](#adr-011--operations-hub-scope) | D-026 first application and initial scope under D-019 and D-021 | Approved | 2026-12-21 |
| [ADR-012](#adr-012--production-technology-and-start-of-production-code) | D-001 and D-008 production technology and start of production code | Approved | 2026-12-23 |
| [ADR-013](#adr-013--postgresql-as-the-first-database) | D-004 and D-013 first database | Approved | 2026-12-23 |
| [ADR-014](#adr-014--desktop-and-laptop-layout-for-the-first-release) | D-027 desktop and laptop layout for the first release | Approved | 2026-12-23 |
| [ADR-015](#adr-015--service-transport) | D-002 Service transport | Approved for first slice | 2026-12-24 |
| [ADR-016](#adr-016--hosting-and-deployment) | D-003 Hosting and deployment | Approved for first slice | 2026-12-24 |
| [ADR-017](#adr-017--dataset-encoding) | D-007 Dataset encoding | Approved for first slice | 2026-12-24 |
| [ADR-018](#adr-018--jobs-caching-and-file-storage) | D-014 Jobs, caching and file storage | Approved for first slice | 2026-12-24 |
| [ADR-019](#adr-019--publication-reviews) | D-015 Publication reviews | Approved for first slice | 2026-12-24 |
| [ADR-020](#adr-020--online-operation) | D-016 Online operation | Approved for first slice | 2026-12-24 |
| [ADR-021](#adr-021--postgresql-business-write-evidence) | D-004 PostgreSQL business write evidence | Approved for D1 | 2026-12-26 |
| [ADR-022](#adr-022--operations-hub-connection-policy) | D-010 Operations Hub connection policy | Approved for Operations Hub | 2026-12-26 |
| [ADR-023](#adr-023--first-slice-contracts-and-boundaries) | D-028 First-slice contracts and boundaries | Approved for Operations Hub | 2026-12-27 |

## ADR-001 — Legacy defect disposition policy

**Status:** Approved
**Owner:** Product/domain owner, Mark Raysmith
**Decision register ID:** D-011
**Affected requirements:** DEF-001..DEF-038; FR-INV-008, FR-INV-009;
NFR-SEC-001, NFR-SEC-003, NFR-REL-001

### Context

The source contains 38 recorded defects, but no deployed user or consumer
depends on them. Preserving defects by default would reproduce unsafe or
incorrect behavior without a compatibility benefit.

### Decision

`Fix` or `Retire` is the default. `Preserve` requires a recorded product reason.
The Product/domain owner approves each disposition with the security owner and
affected technical owner. Applied on 10 October 2026, DEF-011, DEF-023,
DEF-025, DEF-027, DEF-028, and DEF-034 are Retire; the other 32 are Fix.

### Consequences and validation

Every Fix is an intentional difference requiring an acceptance test.
AT-DEF-001..AT-DEF-038 in
[annper-requirements-traceability.md](../generated/annper-requirements-traceability.md) provide the mapping. A
later disposition change requires a new decision, specification version, and
regenerated traceability.

**Approved by:** Mark Raysmith as Product/domain owner, Security owner, and
Migration technical lead on 2026-10-10.

## ADR-002 — Desktop-bound behavior and legacy control scope

**Status:** Approved
**Owner:** Product/domain owner with UI/workflow owner, Mark Raysmith
**Decision register ID:** D-017
**Affected requirements:** Functional specification section 32.1;
FR-NAV-008, FR-CTL-LU-006, FR-CTL-API-005, FR-CTL-USE-005..007,
FR-INV-012, FR-ACC-004; NFR-UI-001, NFR-ACC-001, NFR-SEC-001

### Context

Several verified behaviors depend on workstation identity, local files,
installed Office, operating-system windows, or fixed coordinates. A browser
cannot reproduce them literally without excluded plug-ins or local agents.

### Decision

Approve the design section 7.7 web equivalents:

| Area | Approved equivalent |
|---|---|
| Identity | Identity-provider subject; workstation identity is never authority |
| Shell layout | Browser-owned window geometry; application preferences retain relevant layout state |
| Element coordinates | Responsive order and grouping; authored coordinates are ignored |
| Detach/Reattach | Separate window or route sharing the authenticated session |
| Diagnostics | Server telemetry plus About and authorized support views |
| Print | Print view or download without preserving window bounds |
| Export | Server-generated files; Export All produces one multi-sheet job output |
| Messages | Subject, role, application, group, or system audiences |

Do not preserve standard-Windows-menu mode, arbitrary-depth navigation,
distinct contracts for the retired legacy lookup/Outlook controls and tooltip
helper, or design-time setter guards.

### Consequences and validation

The approved equivalents, not the literal desktop behavior, are the acceptance
baseline. Validate through the affected FR rows, FR-ACC-004, NFR-UI-001, and
NFR-ACC-001. A change requires a new decision and controlled document versions.

**Approved by:** Mark Raysmith as Product/domain owner and UI/workflow owner on
2026-10-10.

## ADR-003 — PLM, aggregation, and limit processing out of scope

**Status:** Approved
**Owner:** Product/domain owner, Mark Raysmith
**Decision register ID:** D-020
**Affected requirements:** FR-AGG-*, FR-LIMIT-*, FR-PLM-*; WDES-009

### Context

The Aggregator exists in source, the Limit Server is source-only, and most PLM
capabilities are documentation-only. No authored application needs them.

### Decision

PLM, aggregation, and limit processing are out of scope for the rebuild. The
reference application's Run limit check remains an ordinary Action DataClass.

### Consequences and validation

No acceptance test is implemented for the excluded rows. Reopening scope
requires a new decision and authored contracts, metadata, and acceptance cases.

**Approved by:** Mark Raysmith as Product/domain owner on 2026-10-10.

## ADR-004 — OpenID Connect sign-in with a server-side session

**Status:** Approved
**Owner:** Security owner, Mark Raysmith
**Decision register ID:** D-005
**Affected requirements:** FR-SEC-001..003, FR-SEC-009, FR-SHUT-002,
FR-START-009; NFR-SEC-001..003; WDES-003, WDES-017, WDES-026

### Context

The legacy system trusted workstation and caller-supplied identity. The web
platform requires identity established at a trusted boundary without exposing
provider tokens to browser script.

### Decision

Interactive users authenticate through OpenID Connect authorization code flow
with PKCE. The host retains provider tokens and server-side session state. The
browser receives only a regenerated opaque identifier in an HttpOnly, Secure,
SameSite cookie scoped to the application origin. The identity-provider product
is deployment configuration. Automated-client identity remains a separate
decision before the first automated contract is published.

### Consequences and validation

State-changing requests require CSRF protection. Session state must work
without instance affinity, and the client/API edge presents one origin. Validate
WDES-026 and NFR-SEC-001..002 at Gate D and complete independent penetration
testing at Gate F.

**Approved by:** Mark Raysmith as Security owner and Migration technical lead
on 2026-10-10.

## ADR-005 — Engine-agnostic platform store and configurable providers

**Status:** Approved
**Owner:** Migration technical lead with Database owner, Mark Raysmith
**Decision register IDs:** D-004 and D-013
**Affected requirements:** FR-ARCH-001, FR-CONN-*, FR-META-003, FR-INV-004;
NFR-REL-001, NFR-REL-002, NFR-DR-001, NFR-BUILD-001; WDES-011, WDES-025

### Context

No database, licence, hosting constraint, or authored application selects an
engine. A generic-SQL abstraction would still leak differences in locking,
paging, types, and errors.

### Decision

The platform store is accessed only through a store adapter and may use any
engine that passes the common store conformance suite. Application providers
are registered adapters enabled only after their integration matrix passes. No
engine is privileged. Gate C selects the first store engine and application
provider; they may be the same.

### Consequences and validation

Platform services contain no engine-specific SQL or driver types. Migrations
are tested for every qualified store engine. At least two store engines must
pass before Gate E. Each additional qualified engine increases integration and
recovery-test cost.

**Approved by:** Mark Raysmith as Migration technical lead and Database owner
on 2026-10-10.

## ADR-006 — Live user administration outside publication

**Status:** Superseded by ADR-008 on 2026-10-10
**Decision register ID:** D-022

This record originally placed application users in live platform-wide
administration outside publication. The owner rejected that model later the
same day. ADR-008 contains the governing rationale and consequences; this
tombstone remains only to preserve record identity.

## ADR-007 — Administrative roles granted in the authoring tool

**Status:** Approved
**Owner:** Security owner with Operations owner, Mark Raysmith
**Decision register ID:** D-023
**Affected requirements:** FR-INV-002; NFR-SEC-001, NFR-SEC-002;
WDES-003, WDES-019, WDES-027, WDES-028

### Context

The design names the people who operate the platform but needs a governed way
to appoint them without allowing self-granting or relying on application roles.

### Decision

Studio roles are a fixed platform set administered inside the authoring tool as
live data. Grants require approval from a second platform administrator;
revocation is immediate; nobody may change their own roles; deployment
configuration names at least two bootstrap platform administrators. Studio
access and application access grant nothing to one another.

### Consequences and validation

The authoring tool provides a Studio-user administration surface and complete
audit. Validate WDES-028 and the NFR-SEC-002 role matrix at Gate D, including
self-change refusal, unapproved grants, and the two-administrator floor.

**Approved by:** Mark Raysmith as Security owner and Operations owner on
2026-10-10.

## ADR-008 — Roles and users belong to each application configuration

**Status:** Approved; supersedes ADR-006
**Owner:** Product/domain owner with Security owner, Mark Raysmith
**Decision register ID:** D-022
**Affected requirements:** FR-SEC-002..006, FR-SEC-008, FR-SEC-009,
FR-INV-001, FR-INV-002; NFR-SEC-002; WDES-007, WDES-023, WDES-027

### Context

The owner rejected ADR-006's platform-wide live user list. The reference schema
scoped roles, memberships, and application assignments by application, and the
desired product model treats one application configuration as a self-contained
publishable unit.

### Decision

Each application owns its roles and users. They are edited in that application's
draft and become effective only when it is validated, approved, and published.
Nothing is shared across applications, and identity-provider groups do not map
directly to application roles.

### Consequences and validation

Publication, digest, comparison, and rollback include roles and users. A user
must be active in the published application configuration and hold one of its
roles. Urgent access removal occurs at the identity provider and by ending
sessions, followed by a configuration publication. Validate WDES-027 and the
NFR-SEC-002 role matrix per application at Gate D.

**Approved by:** Mark Raysmith as Product/domain owner and Security owner on
2026-10-10.

## ADR-009 — Canonical reference source by component

**Status:** Approved on 2026-12-21 following the 2026-12-19 proposal\
**Owner:** Mark Raysmith, Legacy technical owner\
**Decision register ID:** D-009\
**Affected requirements:** FR-PROJ-001..003, FR-BUILD-001..002, FR-BUILD-004,
FR-TOOL-007, FR-GRID-009, FR-EXT-SVC-001..005, FR-CMD-001, FR-CMD-006,
FR-CMD-009, DEF-017..020 and DEF-023

### Context

The [reviewed snapshot](annper-migration-master.md#92-generated-evidence)
contains multiple versions of the same components. The standard projects
identify which files work together. Their members also contain known defects.
The comparison below uses project membership, the source differences and the
archive and type-library evidence in [functional specification section 42](annper-functional-specification.md#42-source-lineage-and-build-integrity-findings).

### Decision

Use these references for interpreting behavior. Follow each project's explicit
member links, including links outside its folder, with the exceptions below.

| Component | Reference and rationale |
|---|---|
| CMP-001, CMP-002 | Use the standard `GenData/AppGUI/GenFormDataGUI.vbp` with its active `MainWindow.frm` and local `CErrorHandler`. The older build omits the explorer, calendar and preview. The backup shell has a different startup contract. |
| CMP-003..006 | Use the top-level `AppClient/GenFormDataClient.vbp` for the client, including form parameters, menus and flash changes. The older build omits these members and nested projects have broken paths. Both GUI and client link `AppShared/frmPopList.frm`. The client links the shared `CExcel` and `CErrorHandler`. |
| CMP-007, CMP-008 | Use `AppServer/GenFormDataServer.vbp` for the server, including its own `CDataset` and timeout timer. The client timer serves polling. Keep the shared server project for comparison and apply the member decisions below. Exclude the unlinked `CAppServerNew`. |
| CMP-009, CMP-010 | Both aggregator projects remain outside scope under D-020. |
| CMP-011, CMP-012 | Use `AppControls/GFDGUICtls.vbp` for control behavior under D-017. The older archive and smoke host provide historical and development evidence only. |
| CMP-013, CMP-014 | Use `AppInterfaces/GDFInterfaces.vbp` for extension signatures, including its client system information and server connection links. Exclude the older marker project and the unlinked dataset copy. D-019 still determines which adapters survive. |
| CMP-015, CMP-016 | The helper stub and incomplete RDS example establish no required behavior or provider support. |

The standard GUI sets `ERR_ON = 0`. The standard client and both server
projects set `ERR_ON = -1`. Retain that distinction when interpreting
conditional error handling (FR-BUILD-004).

| Divergence | Source finding and treatment |
|---|---|
| Dynamic parameter query (DEF-018) | At line 1104 of both `CAppServer.cls` copies, use the `AppShared` projection of `psp.param_seq`. The server member puts it in a malformed table list. The archived query corroborates the shared version. |
| Inactive Simple Service connection | Keep the `AppServer/CDB.cls` guard at line 489. It records an inactive connection without instantiating the helper. The shared copy attempts connection unconditionally in this branch. |
| Simple Service result (DEF-019) | The server stops at line 1452 and ends the function after the call at 1546 without returning its result. The shared assignment at line 1527 is a repair candidate. If D-019 admits this adapter, require a real integration test of successful results, failures and cleanup before accepting that repair. |
| Startup helper (DEF-020) | The active shell calls `GetIniFileString("")` at line 880. The backup defines a zero-argument function at line 537. Use the backup only as evidence of default-file intent (FR-CMD-001). Resolve modern command precedence at Gate B (FR-CMD-006, FR-CMD-009). |

### Consequences and validation

Compare the file list and SHA-256 values with the committed manifest and
check the selected project members against sections 37 and 40 of the
functional specification. Test the two display capabilities independently
in all four combinations (AT-FR-TOOL-007 and AT-FR-GRID-009). For DEF-018,
check that the blank parameter query exposes the set ID and sequence.
For inactive connections, verify that no helper session starts.

The reference establishes provenance only. No legacy build or binary execution
is required. A changed manifest or contradictory source finding reopens the
affected selection for review under D-009.

**Approved on 2026-12-21** by Mark Raysmith as Legacy technical owner.
The [A1 comparison](../IMPLEMENTATION_PLAN.md#a1-reference-verification)
confirmed the manifest, project membership and source differences above.
This approval selects the reference sources. Gate B behavior decisions and
D-019 adapter qualification remain separate.

## ADR-010 — Phase 1 behavior decisions

**Status:** Approved on 2026-12-21\
**Owner:** Mark Raysmith, Product/domain owner\
**Decision register ID:** D-025\
**Affected requirements:** FR-JOIN-005, FR-JOIN-006, FR-EXCEL-002,
FR-CMD-006, FR-CMD-008, FR-CMD-009 and DEF-024

### Context

The [B1 review](annper-functional-specification.md#332-phase-1-behavior-review-and-acceptance-cases)
found three gaps in the reference. The join documentation gives one option
two meanings. Detail export can use the master rows. Host flags can be
overwritten by registry settings after command processing.

### Decision

| Behavior | Approved rule | Reason |
|---|---|---|
| Multiple child matches | Require an explicit policy to reject duplicates, select the first child by a stable total order or expand within declared limits. Keep cache refresh independent. | Provider row order must not change which child appears. Expansion needs a bound. |
| Export | Use the active authorized dataset. Tree output requires an explicit report definition. Export the transformed rows for a report. | A user working on one order's lines must not receive unrelated master records. |
| Host settings | For each setting, approved deployment overrides take priority over environment settings, then administrative defaults. Security constraints always apply. Secrets remain server-side. | Operators need predictable configuration across hosts. Browser input cannot change server policy. |

### Consequences and validation

The compiler validates join policy and report bindings. The export service
checks the selected scope. The host validates effective settings at startup.
Verify with AT-FR-JOIN-006, AT-FR-EXCEL-002 and AT-FR-CMD-006 in §33.2 of
the functional specification. These cases await implementation. A change to
any rule requires product review and a superseding decision for that rule.

**Approved on 2026-12-21** by Mark Raysmith as Product/domain owner.

## ADR-011 — Operations Hub scope

**Status:** Approved on 2026-12-21\
**Owner:** Mark Raysmith, Operations Hub application owner\
**Decision register IDs:** D-026, D-021 and D-019 (initial slice only)\
**Affected requirements:** FR-DC-003, FR-DC-004, FR-EXT-VAL-004,
FR-EXT-FUNC-003, FR-EXT-SVC-001..005, FR-EXT-DB-001, WDES-004 and WDES-024

### Context

The [dependency review](../IMPLEMENTATION_PLAN.md#b2-operations-hub-scope)
found two editable datasets and two read-only lookup datasets on one logical
business connection. The customer query is a provider procedure. The screens
require no legacy helper or second business write destination.

### Decision

- **D-026.** Mark Raysmith owns Operations Hub (`ops`). Deliver Order register
  and Customer records first, with their Studio publication workflow and
  lookup dependencies. Risk & Controls is an isolation fixture only.
- **D-021.** Operations Hub writes to one business target per mutation through
  `ops-db`. Reject dual-source definitions. No provider pair is approved.
  Keep transaction-linked outcome evidence and durable delivery obligations.
- **D-019.** Admit no legacy validation, function, Simple Service or database
  helper in this slice. The platform-wide extension decision remains open.

### Consequences and validation

Reject an additional business write destination or legacy helper binding
before activation. Verify zero provider changes, an unchanged active digest,
and separate application access using AT-FR-DC-004, AT-WDES-024, AT-WDES-004
and AT-WDES-027. A future dual-source need requires a new scope decision
and provider-pair qualification under design §14.6. An extension requires
its own D-019 review. This decision leaves the B3 catalogue, fixtures,
physical database policy and Gate B outcome for separate review.

**Approved on 2026-12-21** by Mark Raysmith in the product/domain, database
and migration technical lead roles.

## ADR-012 — Production technology and start of production code

**Status:** Approved on 2026-12-23\
**Owner:** Mark Raysmith, UI/workflow owner and Migration technical lead\
**Decision register IDs:** D-001 and D-008\
**Affected requirements:** NFR-BUILD-001, NFR-ACC-001, NFR-UI-001,
NFR-PERF-001..004; WDES-002, WDES-018

### Context

annper, Unify and Query Studio are parts of one suite. The owner requires
their look, feel and usability to be identical and to follow Unify, with the
same UI stack at the same versions. Unify and Query Studio already use
Java 25 and Quarkus 4.0.1. The earlier delivery sequence held all production
code until Gate C, although Phase 2 includes building the foundation that
the gate reviews.

### Decision

- **Server.** Use Java 25 and Quarkus 4.0.1 in JVM mode, built with Maven.
  The original layout assigned a Maven module to each business area and
  adapter. See the build layout amendment below.
- **UI.** Use React with strict TypeScript for Workspace and Studio, at
  Unify's versions in the table below.
- **Design.** Unify's mockup defines the look, feel and usability. The annper
  prototype defines the functions. Build both independently of those files.
- **Start.** Begin production code now with the
  [D1 foundation](../IMPLEMENTATION_PLAN.md#first-production-work--d1).
  Gate C reviews D1. Later packages wait for Gate C.

| Component | Version at 27 December 2026 |
|---|---|
| Node.js and npm, for building only | 22.22.2 and 10.9.4 |
| React and React DOM | 18.3.1 |
| TypeScript | 5.7.2 |
| Vite | 6.4.6 |
| Ant Design and Ant Design icons | 5.26.5 and 5.6.1 |
| React Router | 7.18.8 |
| Redux Toolkit, for RTK Query, and React Redux | 2.10.1 and 9.2.0 |
| Zustand | 5.0.8 |
| Zod | 4.2.1 |
| Recharts | 3.1.2 |

On 27 December 2026 Mark Raysmith approved the [coordinated suite update](../reviews/2026-12-27-gate-c.md#suite-update).
It replaces Vite 6.4.3 and React Router 7.18.2 where installed and aligns
Vitest and its V8 coverage plugin at 4.1.12.

### Consequences and validation

The owner chose one stack for the suite. No scored comparison with other
frameworks was made. The [order validation program](../reviews/2026-12-23-qualification/order-validation.md)
showed most of these tools working together in one small form, in Chrome
only and with an older Zod version. Grids, trees, charts, screen-reader
speech and performance have not been checked. R-009 therefore stays open.
D1 checks the shared controls and Gate D requires the production screens to
meet the accessibility and performance targets.

An upgrade must reach every product in the suite. If a production screen
cannot meet a target with this stack, record a superseding decision. The
API contract and the Java core do not depend on the UI framework.

**Approved on 2026-12-23** by Mark Raysmith as UI/workflow owner and
Migration technical lead.

### Build layout amendment · 2026-12-23

The initial split required a separate POM for each business area, even
when it held only a package declaration. The revised build groups business
packages in `core` and integration packages in `adapters`. The API belongs
to `host`. The other modules are `startup`, `worker` and `ui`.

Maven keeps third-party libraries out of production core code. Architecture
tests check the [package rules](../IMPLEMENTATION_PLAN.md#2-java-core-and-processing)
against compiled classes, including dependencies within each jar. Run
`mvn clean verify` to check these rules and both packaged programs.
This amendment records the implementation change under D-008. The original
approval above covers the original decision.

## ADR-013 — PostgreSQL as the first database

**Status:** Approved on 2026-12-23\
**Owner:** Mark Raysmith, Database owner and Migration technical lead\
**Decision register IDs:** D-004 and D-013\
**Affected requirements:** FR-ARCH-001, FR-CONN-*, FR-META-003, FR-INV-004;
NFR-REL-001, NFR-REL-002, NFR-DR-001; WDES-005, WDES-011, WDES-020, WDES-025

### Context

[ADR-005](#adr-005--engine-agnostic-platform-store-and-configurable-providers)
keeps the platform independent of any one database and leaves the first
engines to a later selection. Unify and Query Studio both store their own
data in PostgreSQL and manage its schema with Flyway.

### Decision

Use PostgreSQL first for both purposes: the platform store and the Operations
Hub business data. Keep them in separate databases with separate credentials,
migrations and adapters. Start with PostgreSQL 19, the version Unify uses for
its store. Manage the platform schema with Flyway.

ADR-005 continues to apply. Core and API code contain no PostgreSQL types or
SQL, and a second store engine must pass before Gate E.

### Consequences and validation

This selects PostgreSQL. It does not qualify it. Before Gate C, the store
adapter must pass the store conformance suite (WDES-025) and the provider
adapter must pass real tests of typed values, row versions, exact row counts,
rollback, restart and lost acknowledgements (WDES-005, WDES-011, WDES-020).
The Operations Hub connection policy is covered by ADR-022. If an adapter cannot
pass, select another engine through a superseding decision. The adapter
boundary limits that change to the adapter, its migrations and configuration.

**Approved on 2026-12-23** by Mark Raysmith as Database owner and
Migration technical lead.

**D1 qualification on 2026-12-26.** Mark Raysmith approved both adapters
subject to a successful [rehearsal](../reviews/2026-12-26-gate-c.md#platform-v2).
The upgrade and software rollback passed with platform V2 retained.
D-013 covers the tested PostgreSQL 19.0 platform store. D-004 covers the
PostgreSQL 19.0 business provider for single-target transactions under ADR-021.
Both use JDBC 42.7.14 and Flyway 13.12.2. The owner accepted the Flyway
verification warning through PostgreSQL 18 for this tested scope. Recheck
migrations and both suites on upgrades. Production deployment and Gate C
require separate decisions.

## ADR-014 — Desktop and laptop layout for the first release

**Status:** Approved on 2026-12-23\
**Owner:** Mark Raysmith, Product/domain owner and UI/workflow owner\
**Decision register ID:** D-027\
**Affected requirements:** FR-ACC-004, FR-ACC-005, FR-ACC-019; NFR-ACC-001,
NFR-UI-001; WDES-013

### Context

All products in the suite follow Unify, which is designed for desktop and
laptop use. annper's design also carried a compact layout from the prototype
for pages up to 760 CSS pixels wide or 650 high. It added a navigation
drawer and a collapsed form of each grid.

### Decision

- Support desktop and laptop displays in the first release, at the
  client-display profiles in functional specification section 44.
- Do not design, build or test phone or tablet layouts, the navigation
  drawer or the collapsed grid layout.
- Keep full keyboard use and 200% zoom in scope. In a small window or at
  high zoom, follow Unify's behavior for the same control.
- Keep Studio's List, Preview and Edit views for windows up to 1100 CSS
  pixels wide. A 1366-pixel laptop at 125% scaling is about 1093 wide.

### Consequences and validation

NFR-UI-001 is unchanged. A 1366×768 display at 200% scaling leaves about
683×384 CSS pixels, and every function must stay reachable there by
stacking or scrolling. Validate the full profile matrix with keyboard and
automated accessibility checks at Gate D.

Acceptance case 13 no longer exercises compact layouts or the drawer. The
prototype keeps its compact layout and tests as a reference only.

A later release can add a compact layout through a new decision. It would
then apply to every product in the suite.

**Approved on 2026-12-23** by Mark Raysmith as Product/domain owner and
UI/workflow owner.

## ADR-015 — Service transport

**Status:** Approved for the first slice on 2026-12-24\
**Owner:** Migration technical lead\
**Decision register ID:** D-002\
**Affected requirements:** WDES-004, WDES-012, WDES-017, WDES-026\
**Approved by:** Mark Raysmith as Migration technical lead.

### Context

The [v1 API](../../server/host/src/main/openapi/openapi.json) exercises JSON and structured problems. D1 exercised loopback HTTP. The live channel has no proxy, reconnect or revocation evidence yet.

### Decision

Use same-origin HTTPS, versioned HTTP endpoints under `/api/v1`, OpenAPI 3.1 and JSON. Keep the sign-in redirects separate as in design §13.2. Require server sessions, CSRF checks on changes and fresh authorization on every request. Use bounded polling for status and invalidation. Stop on access loss and resume from a fresh authorized read. Only the isolated D1 test uses loopback HTTP.

### Consequences and validation

Polling adds requests and limits how quickly updates arrive. Defer the live channel. Before enabling push, test proxy buffering, reconnect, duplicate delivery, session revocation and capacity. A stream failure must leave authorized polling available.

## ADR-016 — Hosting and deployment

**Status:** Approved for the first slice on 2026-12-24\
**Owner:** Operations owner\
**Decision register ID:** D-003\
**Affected requirements:** NFR-AVAIL-001, NFR-REL-003, WDES-018, WDES-026\
**Approved by:** Mark Raysmith as Operations owner.

### Context

The [rehearsal](../reviews/2026-12-24-deployment.md) proved separate host and worker processes, independent databases and compatible software rollback on one test machine. It supplied no production sizing or placement evidence.

### Decision

Retain an isolated nonproduction deployment. Serve both browser applications and the API from the host. Run the worker independently. Keep separate platform and business credentials and networks. Limit the business connection to authorized provider work. Use an approved HTTPS edge and injected secrets before authenticated access. Keep session and revocation state shared across hosts.

### Consequences and validation

Defer production platform, placement and replica counts. Before external exposure, review identity, database reachability, network policy, residency, availability, capacity, backup, recovery and cost. Exercise revocation across hosts and a compatible rollback. Keep the deployment isolated if any check fails.

## ADR-017 — Dataset encoding

**Status:** Approved for the first slice on 2026-12-24\
**Owner:** Migration technical lead\
**Decision register ID:** D-007\
**Affected requirements:** WDES-004, WDES-005, NFR-I18N-001\
**Approved by:** Mark Raysmith as Migration technical lead.

### Context

The first contract covers individual values. The [dataset example](annper-modern-web-system-design.md#133-typed-dataset-envelope) separates metadata from rows. No representative comparison of complete dataset encodings has been recorded.

### Decision

Use typed JSON with stable column IDs, a definition digest, column metadata and row keys and versions. Encode exact decimals and 64-bit integers as strings. Preserve date-only, time-only, local date-time and UTC instant as distinct values. Distinguish absent, null, empty text, zero and false. Use authorized references for large binary values. Reject unsupported values without coercion.

### Consequences and validation

Defer encoding optimisation. Before publishing a dataset endpoint, version its schema, generate the client types and test both screens with representative pages, precision limits, conditional reads and compatibility cases. Reject a lossy or incompatible representation. Introduce a new version if the wire format must break compatibility.

## ADR-018 — Jobs, caching and file storage

**Status:** Approved for the first slice on 2026-12-24\
**Owner:** Operations owner\
**Decision register ID:** D-014\
**Affected requirements:** WDES-009, WDES-017, WDES-021, WDES-025\
**Approved by:** Mark Raysmith as Operations owner.

### Context

D1 tested PostgreSQL job leases and recovery. The worker currently records its heartbeat. Operation receipts alone do not deliver post-commit effects.

### Decision

Use the platform store for durable jobs. For required effects, persist the intent with the business change and use a database poller with stable event IDs, bounded retries and deduplication. Preserve the approved DataClass caching rules. Bypass reuse when current access or freshness cannot be proven. No external broker, distributed cache or object store is required for the first two screens. Keep dependent file features disabled until controlled storage is available.

### Consequences and validation

Defer external infrastructure. Before enabling it, demonstrate delivery and lease semantics, recovery, encryption, expiry, access isolation and capacity. Verify crash recovery and invalidation before admitting cache reuse. Never replay the business write to recover delivery.

## ADR-019 — Publication reviews

**Status:** Approved for the first slice on 2026-12-24\
**Owner:** Product/domain owner\
**Decision register ID:** D-015\
**Affected requirements:** WDES-007, WDES-019, WDES-027, WDES-028\
**Approved by:** Mark Raysmith as Product/domain owner.

### Context

Studio already separates grant administration from publication. The prototype illustrates three review roles. Production needs an explicit way to determine which independent reviewers must sign a candidate.

### Decision

Require an independent approval for each area changed by a publication. Use the impact analysis to identify the affected areas, including security, connections, queries, actions and executable integrations. Refuse publication when an area or its reviewers cannot be resolved. Require a different eligible Approver for each required area, independent of the author and contributors. Bind each reason to the exact application, draft, digest, schema and compiler versions, diagnostics and warning decisions. Only an authorized Configurator may publish. The prototype's Product, Security and Test roster is illustrative.

### Consequences and validation

Recheck eligibility and the active base at activation, including scheduled activation. Refuse missing, revoked or conflicting approvals. Invalidate on edit even after undo. Retain eligible approvals on identical successful validation. Test stale schedules, changed warnings and reviewer independence before D4 publication. Keep publication blocked when coverage cannot be determined. Changes to this policy require review. Studio grants continue under ADR-007.

## ADR-020 — Online operation

**Status:** Approved for the first slice on 2026-12-24\
**Owner:** UI/workflow owner\
**Decision register ID:** D-016\
**Affected requirements:** WDES-017, WDES-020, NFR-REL-003\
**Approved by:** Mark Raysmith as UI/workflow owner.

### Context

Design §7.6 already adopts online-only operation. The first slice has no approved offline data store or conflict policy.

### Decision

Retain online-only operation. Indicate connectivity loss, suspend server work and preserve permitted unsaved input in the current view under the session rules. Do not persist private drafts in browser storage or queue writes for later replay. Recheck identity, grants and version on reconnect. Resolve an uncertain submission by its original identity before permitting another write.

### Consequences and validation

Test disconnect before and after submission, reconnect with changed permissions and expiry while editing. Clear or re-scope sensitive state on identity change. Offline editing requires a superseding decision addressing encryption, expiry, conflict handling and support.

## ADR-021 — PostgreSQL business write evidence

**Status:** Approved for D1 on 2026-12-26\
**Owner:** Database owner\
**Decision register ID:** D-004\
**Affected requirements:** WDES-005, WDES-011, WDES-020, WDES-021, WDES-024\
**Approved by:** Mark Raysmith as Database owner, conditional on the rehearsal that passed on 26 December.

### Context

The platform and business databases commit independently. A lost reply can leave the platform operation unresolved after the business change commits. [ADR-013](#adr-013--postgresql-as-the-first-database) selects PostgreSQL. Design §14.6 requires the provider to prove the outcome.

### Decision

Limit the evidence to single-target writes in the tested PostgreSQL 19 adapter. Reserve the operation on the platform first. The [provider](../../server/adapters/src/main/java/dev/mars/annper/adapter/provider/postgres/PostgresProvider.java) inserts a unique [receipt](../../server/adapters/src/main/resources/db/business/V1__provider_receipts.sql), performs the edits and records the ordered row IDs and versions in one business transaction. Uniqueness on operation ID and on subject, application, scope and request key prevents two committed copies. Reject reuse with different input.

Derive the expected number of results from the immutable change set. Record it
with the input digest on the platform before dispatch. The [platform baseline](../../server/adapters/src/main/resources/db/platform/V1__platform_store.sql)
allows an absent count for earlier reservations. Preserve those operations
for lookup and support review. Never reconstruct a missing count from the
receipt being checked.

After an uncertain commit, require a matching receipt including the definition
version and input digest. The header count and number of ordered results must
both match the platform count. Require consecutive positions starting at zero
and positive row IDs and versions. Missing or inconsistent evidence leaves the
outcome unknown. Keep the evidence and refuse fresh submission while unresolved.
The platform record alone cannot prove a commit.

### Consequences and validation

The [provider suite](../../server/adapters/src/test/java/dev/mars/annper/adapter/provider/postgres/PostgresProviderTest.java) proves contention, rollback and recovery after dropping the commit reply. It drives reconciliation explicitly. Before enabling an application, prove its key mappings, scoped grants and write semantics. Require separately proven durable effect intents and freshness checks before enabling dependent caching. Keep unsupported operations and dual-source writes disabled. Requalify on a change to the engine, driver, schema or transaction strategy.

## ADR-022 — Operations Hub connection policy

**Status:** Approved for Operations Hub on 2026-12-26\
**Owner:** Database owner\
**Decision register ID:** D-010\
**Affected requirements:** FR-ACC-008, FR-ACC-011, WDES-005, WDES-011, WDES-020, WDES-024\
**Approved by:** Mark Raysmith as Database owner.

### Context

The [approved catalogue](../../tests/fixtures/operations-hub.mjs) uses dataset-specific
codes. The D1 provider accepts positive numeric IDs. The [fixture checks](../../tests/contracts/Test-OperationsHub.mjs)
demonstrate a lossless conversion for the sample records. Approval covers the
mapping and connection policy and allows testing with disposable objects.

### Decision

Use one registered business connection, `ops-db`, isolated from the platform.
The installer owns migrations. Give the provider only the approved reads,
single-target writes and receipt access. Keep credentials outside authored
metadata. Resolve every object through the approved catalogue.

| Dataset | Read | Change target | Key prefix |
|---|---|---|---|
| Orders | `orders-view` | `orders-table` | O |
| Customers | `customers-query`, read-only with no application parameters | `customers-table` | C |
| Products | `products-view` | None | P |
| Employees | `employees-view` | None | E |

Map the expected prefix and a canonical positive decimal suffix to the
dataset and signed 64-bit key. Reject aliases, overflow and mismatched prefixes.
Enforce row scope from the authenticated region, including lookups, and require
the original row version on updates and logical deletes. Check field grants
before returning data. Preserve existing inactive customer links and exclude
inactive customers from new choices.

### Consequences and validation

Before enabling the mapping, verify object definitions and grants with the
runtime identity. Exercise O52 and C43, exact GBP values, hidden credit,
stale versions, cross-region denials, read-only lookup targets and blocked
deletion of referenced customers. Reject any incompatible mapping and return
it to the database owner for review. Other applications require their own
D-010 decisions.

## ADR-023 — First-slice contracts and boundaries

**Status:** Approved for Operations Hub on 2026-12-27\
**Owner:** Migration technical lead, security and operations owners\
**Decision register ID:** D-028\
**Affected requirements:** WDES-001, WDES-003, WDES-004, WDES-027, WDES-028, NFR-OBS-001, NFR-SEC-003\
**Approved by:** Mark Raysmith for the first slice.

### Context

Design §35 requires versioned interfaces and agreed security and operations
boundaries before work starts on the two Operations Hub screens. The
[26 December review](../reviews/2026-12-26-gate-c.md#proposed-contracts-for-the-first-slice)
sets out the compatibility checks for each interface.

### Decision

Use the [release manifest](../../scripts/release/contracts.json). The API
under `/api/v1`, metadata schema, compiler, policy, provider, UI components
and telemetry each start at 1.0.0. The Operations Hub catalogue is `ops-b3.1`.
Record the exact combination with each candidate. Patch changes preserve
observable behaviour. Minor versions may add optional features that earlier
consumers can ignore. Breaking changes require a new major version and
tested migration and rollback. Reject unsupported combinations before
publication and renew approvals when a reviewed version changes.

On 27 December 2026 Mark Raysmith approved API 1.1.0 for Operations Hub
subject to [verification](../reviews/2026-12-27-published-access.md#verification).
The checks passed. The addition is `GET /api/v1/session` for the signed-in
subject's published application and permitted display options. The existing
validation operation and other version pins are unchanged. This approval
excludes business data, writes and production deployment.

Mark Raysmith also approved API 1.2.0 and metadata schema and compiler
1.1.0 for Operations Hub on 27 December 2026, subject to successful
[verification](../reviews/2026-12-27-operations.md#verification).
The checks passed on disposable databases and Keycloak. The approval
covers scoped queries and changes, Studio drafts, review and publication,
administrative session termination and provider sign-out. The catalogue,
policy, provider, component and telemetry versions remain unchanged.
Production deployment is excluded.

- Use same-origin HTTPS, a server session, CSRF checks and fresh authorization.
  Deny stale sessions and clear protected client state on revocation.
- Restrict worker claims and renewals to the platform store. Recover expired
  leases without repeating business writes.
- Separate runtime and migration grants. Limit access to approved objects
  and scoped operations under ADR-022. Keep business credentials out of
  authored definitions and the browser.
- Restrict and audit diagnostic access. Keep credentials, private request
  values and row contents out of logs. Test trace continuity and sink failures.

### Consequences and validation

The release check compares the API and catalogue to their declared versions.
The other versions define implementation targets. Require the
[boundary checks](../reviews/2026-12-26-gate-c.md#boundary-review-for-owners)
before enabling each capability. The shared platform owner login in the
disposable D1 environment cannot demonstrate separate runtime privileges.
Keep production deployment and environment promotion under their own review.
