# annper implementation plan

**Read-only prototype.** Treat `prototype/` and `Start-Annper-Demo.cmd` as read-only visual and functional references. Preserve the prototype configuration, fixtures, demo, validation scripts and associated prototype tests. Build Workspace, Studio, the Java services and their tests independently of these files. Keep the existing modularity experiment separate from production.

Do not edit, move, delete, refactor, regenerate or migrate prototype files. Keep formatters, dependency installation, build output and test updates away from them. Use observed behavior to write independent production code and tests. Do not import or package prototype code, assets or fixtures.

**Version 1.28 · Production delivery plan · Updated 1 January 2027**

**Current work.** [Gate C passed](controlled/annper-migration-master.md#gate-c--architecture-approved) and the [readiness review](reviews/2026-12-27-gate-c.md) records approval to start Phase 3. The Operations Hub team is verifying D4–D9, including withdrawal, recovery after interrupted saves, scoped reads, accessible editing and rollback. Gate D remains open.

The [controlled document register](controlled/annper-document-control.md#3-document-register) governs scope, precedence and approvals. Gates A and B passed on 21 December 2026. Mark Raysmith approved the technology and the start of production code on 23 December 2026 in [ADR-012](controlled/annper-architecture-decisions.md#adr-012--production-technology-and-start-of-production-code) and [ADR-013](controlled/annper-architecture-decisions.md#adr-013--postgresql-as-the-first-database).

**Contents**

- [1. Architecture and build boundaries](#1-architecture-and-build-boundaries) · [2. Java core and processing](#2-java-core-and-processing) · [3. Java API and transaction contract](#3-java-api-and-transaction-contract) · [4. Production user interface](#4-production-user-interface)
- [5. Implementation sequence](#5-implementation-sequence) · [6. Acceptance and production readiness](#6-acceptance-and-production-readiness) · [7. Decisions and immediate next step](#7-decisions-and-immediate-next-step) · [Operations Hub backlog](#operations-hub-backlog)
- [UI acceptance register](#ui-acceptance-register)

Build annper in three layers. **The Java server owns every business decision and all processing. The Java API exposes those capabilities to clients. Workspace and Studio provide the production browser experience.** A user must be able to close every browser and have an accepted job, scheduled publication or interrupted transaction reach a recoverable outcome.

Deliver the first usable application through all three layers. A configurator publishes **Order register** and **Customer records** in Studio. An editor uses them in Workspace. A reader sees only permitted data. Support can establish the result of an interrupted save after a restart. The same software must render a new published caption without a UI build or a server code change.

## 1. Architecture and build boundaries

The [production build](../README.md#maven-layout) has six Maven modules. The HTTP API lives in the web host. The host and background worker are separate Java programs that share the core, adapters and startup configuration. The host also serves Workspace and Studio. This lets scheduled work continue independently of web traffic. [D-003](controlled/annper-architecture-decisions.md#adr-016--hosting-and-deployment) approves this separation and defers production placement.

```text
Workspace UI      Studio UI
      └──────┬───────┘
       typed web client
             │ HTTPS
             ▼
        Java HTTP API              Java worker
             │                         │
             └───────────┬─────────────┘
                         ▼
           Java application services
             domain rules and policy
                         │ interfaces owned by core
                         ▼
               Java provider adapters
              ┌──────────┼───────────┐
       platform store    │      identity, files,
                  application   messaging and
                   databases    external services
```

**Approved technology.** Use Java 25 and Quarkus for the HTTP host and worker, and React with strict TypeScript for both UI applications ([ADR-012](controlled/annper-architecture-decisions.md#adr-012--production-technology-and-start-of-production-code)). Use PostgreSQL first for the platform store and for business data ([ADR-013](controlled/annper-architecture-decisions.md#adr-013--postgresql-as-the-first-database)).

| Location | Responsibility | Build rule |
|---|---|---|
| `server/core/` | One Java package for each area in [section 2](#2-java-core-and-processing). Together they hold the Java domain types, rules, application services, use-case interfaces and interfaces for external systems | No web framework, transport objects, SQL, drivers or UI dependencies |
| `server/adapters/` | One module with separate packages for each external system. Start with `adapter.store.postgres` for the platform store and `adapter.provider.postgres` for business data. `adapter.store.conformance` holds the tests that every platform store must pass. Add identity in D2, then files, messaging and other integrations when a package needs them | Implement core interfaces. Confine engine and vendor types here |
| `server/host/` · `api` package | Java endpoints, HTTP request and response types, versioned schema, authentication integration and error translation | Invoke public core use cases and the shared definition compiler. No driver or concrete persistence access |
| `server/host/` and `server/worker/` | Wire dependencies, configuration, health checks, request handling and durable work dispatch | Only these entry points and `startup` select concrete adapters. Both use the same business services |
| `server/startup/` · `startup` package | Deployment settings, their checks, the log format and the choice of platform store | Used only by the host and worker. No web library and no SQL |
| `server/startup/` · `definition` package | Both the HTTP API and worker compile Operations Hub definitions against the same configured catalogue and compare effective access with the active publication before activation | May use core values, access, release and authoring. No API, adapter, web or database dependencies |
| `server/host/src/test/` | Architecture tests check package ownership and dependencies across all Java modules. Failsafe runs acceptance tests against both packaged programs during verification | Not part of either program |
| `ui/client/`, `ui/components/` | Generated client and transport wrapper, shared accessible controls and design tokens | Components receive display state and emit user intent. Keep network access in the client |
| `ui/workspace/`, `ui/studio/` | Independently composed applications, navigation and per-view state | Depend on shared UI packages. No cross-application imports or direct provider access |

Create these paths in [D1](#first-production-work--d1). Use Maven dependencies and architecture tests to reject cycles, direct API-to-database calls and leakage of framework types into core. Check UI imports, regenerate the client in the build, fail on contract drift and run a compatibility test with the previous supported client. A public contract change must include a migration or versioning decision.

### Shared production baseline · 1

Unify, Unify Query Studio and annper share this target. Each product builds, deploys and owns its data independently. Compare the build manifests and acceptance evidence before claiming implementation parity.

| Area | Common decision |
| --- | --- |
| Look, feel and usability | Identical in every product, and all follow Unify. Use one theme and the same controls, layout conventions, states, keyboard behaviour and wording. Someone who can use one product can use the others. No product-specific exceptions. |
| Prototype preservation | Keep each original prototype and its supporting files intact as a read-only reference. Build and test production functionality independently. Exclude prototype files from production dependencies, builds and deployment. |
| Architecture | One modular Java application per product. A headless Java core owns rules, policy and transactions. A separate Java HTTP API calls public use cases. The browser handles interaction and presentation. Only the composition root selects concrete adapters. Workers call the same use cases. |
| Java and hosting | Java 25, Maven multi-module build, Quarkus in JVM mode, CDI for wiring, Quarkus REST with Jackson, Quarkus OIDC and SmallRye Health. Keep framework dependencies outside domain logic. |
| Persistence | JDBC behind adapters. Use Flyway for application-owned relational schemas where supported. Keep product data, databases and migration histories independent. |
| API and identity | Same-origin HTTPS under `/api/v1`, SmallRye OpenAPI 3.1, generated TypeScript types, scoped authorization, revision checks, idempotent commands, correlation IDs and structured problems. Use OpenID Connect with the product's approved browser session model. Use bounded authorized polling for the first slice. Live streaming is deferred. |
| Browser | React, strict TypeScript, Vite, React Router, Ant Design and its icons. Use Recharts for charts. RTK Query owns cacheable server metadata, Zustand owns shared transient UI state and React owns local edit buffers. Durable state belongs to Java. |
| Client boundary | Generate types with `openapi-typescript`. Centralize Fetch and stream handling in the API client. Validate incoming payloads with Zod. Exclude tokens, credentials and business rows from shared stores, logs and persistent browser storage. |
| Build | Maven installs pinned Node.js and npm with `frontend-maven-plugin`, runs `npm ci`, generates types, checks the contract, runs strict type checking and ESLint, tests and packages Vite assets. Ship the UI with Quarkus. No Node.js runtime in production. |
| Verification | JUnit and Quarkus tests, real databases and protocol fixtures, Vitest, React Testing Library, Java Playwright and axe-core. Verify desktop keyboard use and 200% zoom. Use no mocking framework. Require at least 80% branch coverage separately for frontend API and state code and retain stricter existing gates. |

### annper technology approval

Use the versions in [ADR-012](controlled/annper-architecture-decisions.md#adr-012--production-technology-and-start-of-production-code), which are Unify's. Pin them in the Maven configuration and npm lockfile and compare them with Unify's at each release. **Unify sets the look, feel and usability of all three products.** The annper prototype sets what annper does. Preserve annper's own workflows and provider contracts.

Record any permitted exception with its reason, owner, evidence and review date. The exception process does not apply to look, feel or usability.

### First production work · D1

**Outcome.** A clean checkout builds, tests and starts the production server, the worker and both UI applications against PostgreSQL. The applications have no business features yet. D2 and later packages add them.

| Step | Build | Proof |
|---|---|---|
| 1 · Project structure | Create the Maven build with the `server/` and `ui/` modules above, at the versions in [ADR-012](controlled/annper-architecture-decisions.md#adr-012--production-technology-and-start-of-production-code). | A clean checkout builds. A forbidden dependency, such as SQL in core or a Workspace import in Studio, fails the build. **Built on 23 December 2026.** |
| 2 · Server and worker | Start both programs from the same core, with configuration checks, health checks, logs and correlation IDs. | A missing setting or an unknown database engine stops startup with a clear message. The worker runs without the web server. **Built on 23 December 2026.** |
| 3 · Platform database | Add Flyway migrations and the `adapter.store.postgres` adapter for definition versions, publication state, operation records and jobs. Record the correlation ID of the originating request on each job, and each worker's last sign of life. Write the store conformance tests with it. | On a real PostgreSQL server, two workers race to activate one version and only one succeeds. Operations survive a restart. Migrations run forward and back. A backup restores. WDES-025. **Built on 23 December 2026.** |
| 4 · Business database | Add the `adapter.provider.postgres` adapter with typed values, row versions, exact row counts and transactions. Keep its database and credentials separate from the platform's. Use test tables until D-010 sets the Operations Hub schema. | Two editors conflict on one row version. A failing row rolls back its whole batch. A lost acknowledgement resolves after a restart with exactly one change. WDES-005, WDES-011, WDES-020. **Built on 24 December 2026.** |
| 5 · API contract | Publish the versioned OpenAPI document and the shared error format. Generate the TypeScript types from it. | A contract change without review fails the build. Exact decimals and date-only values survive the round trip. **Built on 24 December 2026.** |
| 6 · UI foundation | Build the shared client, the shared controls and Unify's theme, with empty Workspace and Studio shells. | Colours, fonts, spacing, corners and focus styles match Unify's mockup. Keyboard, 200% zoom and automated accessibility checks pass in both shells. **Built on 24 December 2026.** |
| 7 · Test environment | Run every check from a clean copy with pinned tool versions, including the PostgreSQL tests. Deploy with separate platform and business databases. | The files that passed the tests are the files deployed. The test environment starts, reports healthy and can be rolled back. WDES-018. **Rehearsed on 24 December 2026.** |
| 8 · Gate C | Review D1, qualify the adapters and record decisions for D-002, D-003, D-007, D-014, D-015 and D-016. | [Decisions approved](reviews/2026-12-24-gate-c.md). [Both adapters qualified for D1](reviews/2026-12-26-gate-c.md#platform-v2). [Gate C and design §35 accepted](reviews/2026-12-27-gate-c.md) on 27 December. |

**Step 1 results · 23 December 2026.** A clean copy of the source built on JDK 25 and passed 10 architecture tests and 20 UI tests. The web server from that build served both applications, and the worker ran without opening a port. Three more copies each broke one rule: SQL in core, a Quarkus library in core and a Workspace import in Studio. Each build failed and named the cause. These checks ran on a developer computer.

**Step 2 results · 23 December 2026.** The tests start the packaged web server and worker as separate processes.

- **Settings.** The first setting is `annper.store.engine`, the platform database engine. A missing or empty setting, an unknown engine or a misspelled name in the settings file ends the program with exit code 1 before it opens a port. The message names the setting. For an unknown engine it also lists the supported ones. A misspelled environment variable is not detected by name, so a required setting then counts as missing. A system property takes priority over an environment variable, which takes priority over `config/application.properties` (D-025). An invalid value never falls through to the next source.
- **Health.** The web server answers at `/api/v1/health/live` and `/api/v1/health/ready`. Step 3 added the platform database to readiness.
- **Correlation IDs.** Every response carries `X-Correlation-ID`, the header Unify uses. The server keeps a UUID sent by the caller and replaces anything else, so the browser can still quote the ID when a response is lost.
- **Logs.** Both programs write one JSON object per line. The message about a rejected setting is plain text, because it appears before logging starts. The web server logs how each API request ended, with its correlation ID and without its query string.

A program that cannot start exits with code 1. The worker has no port, so step 3 added its health check through the platform database.

**Step 3 results · 23 December 2026.** The tests use real PostgreSQL 19 servers in containers, so they need Docker. All 29 store tests and 24 tests of the packaged programs pass.

- **Store.** The `release`, `changes` and `jobs` packages define what the platform store must guarantee, and `adapter.store.postgres` implements it. When two workers race to activate a version, one succeeds. Submitting the same request again returns the first operation. Operations and jobs are still there after the database server is killed. Each job keeps the correlation ID of the request that created it. The database rejects changes to saved versions and release history.
- **Common tests.** 27 of the store tests are in `adapter.store.conformance` and know no database product. The second engine that Gate E requires must pass the same tests. The other two check PostgreSQL behavior only.
- **Development schema · 29 December 2026.** Edit [one V1 baseline per database](../README.md#development-databases) in place. Use a fresh disposable database after schema edits. Flyway handles setup and validation. Test startup, restart, backup and restore. Defer incremental migrations and cross-version rollback until a release needs to retain existing data.
- **Settings.** The address, user name and password of the database are now required too. A program that cannot reach the database when it starts exits with code 1. The password does not appear in the logs.
- **Health.** Readiness fails while the platform database is down. `/api/v1/health/well` reports whether any worker recorded a sign of life in the last 30 seconds. The answers say only up or down, because the check that comes with Quarkus published the address of the database during an outage. Both programs recover without a restart.

The programs use only the sign of life so far. The worker runs no jobs, because no job types exist yet. Claiming, renewing and recovering jobs is proven by the store tests alone. Flyway 13.12.2 warns that it has been verified only up to PostgreSQL 18. The owner accepted this limitation for PostgreSQL 19.0 at D1 scope on 26 December.

**Step 4 results · 24 December 2026.** The [provider tests](../server/adapters/src/test/java/dev/mars/annper/adapter/provider/postgres/PostgresProviderTest.java) use separate PostgreSQL 19 servers and credentials for platform and business data. The [sample tables](../server/adapters/src/test/resources/provider/business.sql) exist only in tests. D-010 still governs the Operations Hub schema.

- **Typed data and concurrency (WDES-005).** The adapter binds registered fields and checks the values PostgreSQL returns. It rejects silent rounding, repeated row targets and writes to managed fields. When two editors save the same version, one commits. A missing or inaccessible row causes a conflict. A change matching multiple rows fails. Each failure rolls back the batch.
- **Isolation and cleanup (WDES-011).** The tests exercise generated keys, audit stamps, logical deletion, a cancelled statement and a database timeout. The runtime role can read and insert evidence but cannot update, delete or truncate it.
- **Recovery (WDES-020).** Reserve the scoped key and input digest in the platform store. Only an accepted reservation may execute. The [business migration](../server/adapters/src/main/resources/db/business/V1__provider_receipts.sql) creates a unique receipt and an ordered list of row keys and versions. They commit in the same transaction as the changes. A test drops the database's commit reply, restarts PostgreSQL and reads the receipt through a fresh connection. The original insert exists exactly once. Missing evidence leaves an uncertain operation unresolved.

This is provider-level evidence. The test drives reconciliation explicitly. Authorized status lookup, automatic reconciliation and durable post-commit effects belong to D6 and D7.

**Step 5 · 24 December 2026.** The [v1 contract](../server/host/src/main/openapi/openapi.json) covers stateless validation of typed scalar values and the shared problem response. The later [D-007 decision](controlled/annper-architecture-decisions.md#adr-017--dataset-encoding) approves typed JSON for the first slice. There is no earlier supported client for this first version.

- The [packaged host tests](../server/host/src/test/java/dev/mars/annper/acceptance/WebServerIT.java) compare the published document with the build output and the input to TypeScript generation. [Contract changes](../CONTRIBUTING.md#api-contract-changes) require review.
- The [live client test](../ui/tests/live-contract.mjs) sends precise numbers, a calendar date, a UTC timestamp, false and null through the shared client. Invalid fields return issue paths and the request correlation ID. Business access still depends on the later identity and policy work.

**Step 6 · 24 December 2026.** Workspace and Studio share the [shell](../ui/components/Shell.tsx), controls and light theme. Each entry point supplies its own empty Applications page and help. Search covers these local destinations only. The applications share the step 5 client and make no business requests yet.

- The [theme tests](../ui/tests/theme.test.ts) check native and Ant Design values. They also compare the theme to Unify's mockup when the sibling checkout is present. The UI build enforces 80% branch coverage for the client and separately for application state as it is added.
- The [packaged browser checks](../server/host/src/test/java/dev/mars/annper/acceptance/ShellChecks.java) exercise navigation, search, help, focus restoration and reflow in Chrome at 100% and 200% zoom. They run axe-core on each page and dialog and check the current destination in forced colours. Screen-reader speech and business workflows require later review.

**Step 7 · 24 December 2026.** The [release rehearsal](reviews/2026-12-24-deployment.md) covered a clean copy of the production tree, including pending work based on `8b60999`. The recorded source archive identifies that working copy. A release from a reviewed commit and production promotion are still outstanding.

- Two clean Linux builds using the same Maven 3.9.11 and Temurin 25.0.1 image produced identical SHA-256 hashes for all 254 runtime files. The Windows runner passed 109 Java and 38 UI tests. The packaged tests ran the Linux build's host and worker distributions. The runner's own build output stayed out of deployment.
- The [deployment check](../scripts/release/Test-Deployment.ps1) started separate PostgreSQL 19.0 servers, mounted the programs read-only and checked their files inside each container. It deployed `8b60999`, the candidate and then `8b60999` again. Both UI pages and all three health checks passed each time. Each worker registered a new ID. The OpenAPI endpoint returned 404, 200 and 404 in order.
- The same unsettled operation and provider receipt survived both switches without replay. This covers software rollback on compatible schemas. Schema recovery remains a separate adapter test. Production scanning, approval, signing where required and operational recovery exercises remain later WDES-018 work.

Java packages start with `dev.mars.annper`, following Unify's `dev.mars`. [ModuleRules.java](../server/host/src/test/java/dev/mars/annper/architecture/ModuleRules.java) holds the server rules and [boundaries.mjs](../ui/scripts/boundaries.mjs) holds the UI rules. The [README](../README.md#build-and-run) has the build commands.

Retain D-005 server-side OIDC sessions, HttpOnly cookies and CSRF protection. Preserve the provider-neutral boundaries in D-004 and D-013, and allow the Java worker to run independently.

The [order validation program](../spikes/qualification/) is a separate check of the chosen tools. [Its results](reviews/2026-12-23-qualification/order-validation.md) cover exact amounts, dates, field errors, keyboard use and zoom in one small form. Do not extend it. Its colours, its Zod version and some of its build tools differ from Unify's, so do not copy them. Remove it once the D1 tests cover the same behavior.

## 2. Java core and processing

Give each business area its own Java package in the `server/core/` module. Each package exposes named use cases and owns its rules and state transitions. Calls between packages use those interfaces. Each persistence adapter implements the transaction and concurrency guarantees its business area requires.

The `values` package holds shared types including typed IDs, exact decimals, calendar dates, instants and the request context. It uses no other annper package. The architecture tests fail if a package depends on an area outside its row.

| Core package | Decisions and processing owned by Java | May use |
|---|---|---|
| Identity and access · `access` | Resolve the current subject, session, application, roles, data scope and field permissions. Recheck access on every use case, including downloads, status reads and worker execution | `values`, `audit` |
| Studio authoring · `authoring` | Own drafts by application, entity and revision. Validate edits, enforce concurrency, produce differences and impact reports, and isolate preview from live data and effects | `values`, `audit`, `access`, `release` |
| Compiler and release · `release` | Resolve metadata references, check types and provider capabilities, compile immutable versioned definitions, bind review to a digest, publish atomically, schedule, withdraw and roll back | `values`, `audit`, `access` |
| Workspace runtime · `workspace` | Resolve an admitted version, filter the shell, navigation, commands and screen definitions for the current user, and enforce version compatibility | `values`, `access`, `release` |
| Query and lookup · `query` | Resolve trusted parameters, enforce scope before counts and paging, execute typed filters, sorting, grouping, joins and lookups, and own cache freshness and invalidation | `values`, `access`, `release` |
| Changes and actions · `changes` | Validate business rules, order parent, child and link changes, enforce row versions, execute registered procedures and actions, control transactions and reconcile outcomes | `values`, `audit`, `access`, `release` |
| Preferences and messages · `preferences` | Persist revisioned layouts, filters and shortcuts, resolve message eligibility and timing, and record acknowledgements | `values`, `access`, `release` |
| Jobs, output and integrations · `jobs` | Execute reports, charts, cross-tabs, exports, print preparation and approved external exchanges. Own progress, cancellation limits, secure retrieval, expiry and cleanup | `values`, `audit`, `access`, `release`, `query`, `changes` |
| Audit and support · `audit` | Record actor, application, version, operation, result and correlation identifiers. Provide authorized diagnostics with sensitive values removed | `values` |

Published roles and users belong to each application configuration. The `access` package reads them through its own interface, which the platform-store adapter implements, so it does not depend on `release`.

The `adapter.store.postgres` adapter may use `values`, `audit`, `access`, `release`, `authoring`, `changes`, `preferences` and `jobs`. The `adapter.provider.postgres` adapter may use `values`, `query` and `changes`. The API, host and worker may use any core package. `adapter.store.conformance` may use `values`, `release`, `changes` and `jobs`, and no database library. `startup` may use any core package and adapter. Only the host and worker may use `startup`.

Keep platform configuration and application records behind separate interfaces and credentials. Qualify the platform store independently of each application provider. Start with one write target per operation. Block definitions requiring dual writes until the scope and recovery mechanism for that provider pair are approved and proven under D-021.

Application roles and users travel with each published application (D-022). Fixed Studio grants follow a separate second-person approval process (D-023). Studio access alone confers no business data access. At scheduled activation, recheck the candidate digest, active base version, approvals and current eligibility. A conditional update must allow only one worker to activate the candidate and record the release.

## 3. Java API and transaction contract

The API terminates the browser protocol, checks session and request integrity, validates payload shape and size, translates requests to typed Java commands and maps results to safe responses. The core makes the authorization and business decisions even when invoked by a worker. For example, the API maps an order save to a change command. The change service decides whether the editor can change that order and whether the whole batch can commit.

Use OpenID Connect code flow with PKCE, server-side sessions shared across instances, secure HttpOnly cookies, CSRF protection and explicit sign-out. Keep identity tokens and credentials out of browser scripts. Derive the actor and protected region from trusted server state. Reject supplied policy overrides, SQL, executable metadata and unregistered action names.

| Candidate operations under `/api/v1` | Client contract |
|---|---|
| `GET /session`, `POST /session/application` | Establish authorized application context, capabilities and locale |
| `GET /applications/{id}/shell`, `GET /screens/{id}` | Return only authorized definitions with a version digest. Reauthorize before private cache reuse or HTTP 304 |
| `POST /datasets/{id}/query` | Accept bounded typed criteria and continuation. Return permitted columns, rows, stable keys and versions |
| `POST /datasets/{id}/validate`, `POST /datasets/{id}/changes` | Separate preflight from execution. Return per-row results, validation problems, conflicts and authoritative values |
| `POST /actions/{id}/executions`, `GET /jobs/{id}`, `POST /jobs/{id}/cancel` | Execute registered actions, expose progress and request cancellation within safe boundaries |
| `GET /operations`, `GET /operations/{id}`, `POST /operations/status` | Discover recent work or look up an outcome by ID or original key. All three are read-only |
| `POST /admin/metadata/drafts`, `POST /admin/metadata/versions/{id}/publish` | Submit revisioned drafts and activate reviewed versions. Provide distinct preview, review, scheduling, rollback and grant operations |

Version the API and definition independently. Carry application, screen, definition digest and correlation ID where applicable. Encode large integers and exact decimals losslessly, distinguish calendar dates from instants, and preserve absent, null, false, zero and empty text. Return stable error codes, field paths, safe explanations and retry guidance. Never expose hidden values through conflicts, counts, logs or errors.

### Save and recover an interrupted request

1. Workspace freezes the submitted values, original row versions, row tokens and one idempotency key for that intent. It keeps subsequent edits separate.
2. Java authorizes the request and reserves a durable operation ID against the subject, application, operation scope, key and normalized input digest. A duplicate returns the existing operation. Reuse with different input fails.
3. The core rejects repeated targets before execution. The adapter applies the ordered changes with scope and version checks, verifies exact affected counts and commits the business changes, outcome evidence and durable effect records together. Prove an equivalent transaction-linked recovery strategy for providers that require one.
4. Return `committed`, `rejected`, `conflict`, `failed`, `inProgress` or `unknown` separately from effect delivery. A lost acknowledgement remains unresolved until provider evidence establishes the result. A Java worker reconciles it and delivers pending effects with deduplication.
5. After reconnect or sign-in, Workspace retrieves authorized status with the original key or operation ID. Polling cannot execute a change. Disable resubmission while uncertain, preserve unsaved work and provide the correlation ID for support.

## 4. Production user interface

Use one design system with two distinct workspaces. Unify defines how they look and behave. The prototype defines what they do. UI code owns interaction, rendering, accessibility and unsaved input. It may flag input problems immediately. Java validates every submitted value and computes every business result. Production builds exclude sample identities, embedded records, simulated services and browser-driven publication.

| Surface | Required experience |
|---|---|
| Workspace | Authorized deep links, keyboard navigation, independent tabs and detached views, grids, typed forms, scoped lookups, search, commands, conflict review and recent operations |
| Studio | Visible application and revision, catalogue, inspector, undo and redo, path-specific validation, isolated preview, version comparison, review, release history and rollback |
| Shared controls | Consistent typography, density, spacing, focus and contrast. Use Unify's single light theme. Support forced colors, reduced motion, localization and 200% zoom |
| Failure and recovery | Distinct loading, empty, no matches, forbidden, stale, offline, conflict and unknown-outcome states. Explain the safe next action, preserve valid edits and restore focus |

Key each view by application, definition and instance. Cancel superseded reads and check the response generation **before** changing state, focus, messages or display. Guard preference responses by revision. Clear private data on identity or application changes. On publication, check compatibility and guide users through any required reload without silently abandoning drafts. Keep the first release online-only.

## 5. Implementation sequence

The milestones below use the existing A–F gates. D1–D9 are delivery packages. Hyphenated IDs such as D-008 are architecture decisions.

| Order and owner | Work and dependency | Evidence required to advance |
|---|---|---|
| A · Legacy technical and test owners | Verify the read-only reference inventory and component lineage. Resolve D-009 | [A1 comparison passed](#a1-reference-verification). A2 complete with ADR-009 approved and Gate A passed on 21 December 2026 |
| B · Product and database owners | Confirm Operations Hub behavior, owner, scope, catalogue and fixtures | Gate B passed on 21 December 2026 with B1–B3 complete |
| D1 · Technical and operations owners | After B, under ADR-012 and ADR-013, build the [production foundation](#first-production-work--d1): the Java modules, PostgreSQL adapters, API contract, UI foundation and test environment | A clean checkout builds, passes the database tests on real PostgreSQL and deploys |
| C · Technical, UI, security and operations owners | After D1, review its results and settle the remaining architecture decisions | Gate C passed, with decisions or permitted safe deferrals recorded, and the design §35 review complete before D2 and D3 |
| D2 and D3 · Security, metadata and database | In parallel after Gate C, implement session and policy services, provider catalogue, compiler and store | Revocation works across hosts. Identical inputs yield identical digests. Invalid definitions fail with precise paths |
| D4 · Studio | After D2 and D3, deliver the Java authoring and release services, API and editors together | Publish both screens and their lookups from an empty application list. Race two releases and verify one activation |
| D5 · Workspace | After D4, deliver the authorized shell, definitions, data and lookup services, API, grid and form | Separate sessions see the correct rows and fields. A caption change appears from a newly published definition |
| D6 and D7 · Database and operations | After D5, implement transactional changes, then operation discovery, reconciliation and durable effects | Insert, update and logically delete. Drop a reply, restart, sign in again and establish exactly one change |
| D8 and D9 · UI, test and operations | Complete the workflows after D5–D7, then deploy the same artifacts to test | Keyboard, speech, 200% zoom, security, performance, recovery and rollback evidence passes Gate D |
| E · Capability owners | Expand the proven path across the approved catalogue | Each capability passes core, API, provider and browser acceptance before release |
| F · Operations and release owners | Rehearse restoration, decide environment promotion and user scope under D-024, approve and deploy immutable artifacts | Signed release record, observed service levels, support ownership and exercised rollback |

### Gate D demonstration

Start with empty platform storage and a seeded business database. Author both screens, customer, product and employee lookups, and the region, segment and order status lists. Publish with distinct identities. In a separate Workspace session, filter scoped orders, select a customer and save an order. Verify the generated key and audit stamp. Try to read customer credit as a restricted reader and access a second application without permission, including through conditional requests. Verify the server withholds both.

Edit the same customer in two sessions. Resolve a stale version explicitly. Drop the successful save response, restart the service and recover its result. Publish a caption change with all browsers closed at the scheduled time. Reopen Workspace, verify the version, then roll the configuration back. Confirm that committed customer data and operation history survive.

### Gate E expansion

Use the [journey mapping](reviews/2026-12-20-modularity/baseline.md) to select regression cases for each package.

| Package | Owner and scope | Acceptance evidence |
|---|---|---|
| E1 | Technical and UI leads · typed data, formatting (D-018), joins and refresh | Exercise duplicates, reordered rows and changed cells with two source types |
| E2 | Database owner · editing variants, relationships and qualified writes | Prove key generation, ordering and recovery for each admitted write path |
| E3 | Technical and product leads · Studio editors and governance | Block stale drafts and revoked approvals at activation |
| E4 | Security and UI leads · application switching, permissions, preferences and messages | Verify isolation, session termination, all six message types and failed log destinations |
| E5 | UI and database leads · screen renderers and controls | Exercise the nine sample screens across seven families and approved controls absent from the sample |
| E6 | Database and technical leads · registered actions, procedures and durable jobs | Test duplicate requests, progress, cancellation and recovery |
| E7 | Operations and UI leads · reports, charts, cross-tabs, printing and exports | Inspect workbook cells and types, rendered output and download revocation |
| E8 | Integration owner · approved XML and extension adapters (D-019) | Exercise serialization, transport, parsing, failure isolation and cleanup |
| E9 | Database and test owners · further providers and a second platform-store engine | Run the same conformance suite and trace each catalogue item to a test or scope decision |

Keep PLM, aggregation and specialist limit processing outside scope under D-020.

## 6. Acceptance and production readiness

Carry forward the [M01–M15 scenarios](IMPLEMENTATION_PLAN.md#ui-acceptance-register), [source review](reviews/2026-12-20-modularity/ui-modularity.md) and [experiment results](reviews/2026-12-20-modularity/spike.md) as test inputs. Keep the prototype and Node/SQLite experiment isolated. Their passing tests establish reference behavior only. Reproduce all eight findings against the delivered layers.

| Regression | Required production test |
|---|---|
| Duplicate deletion | Submit the same key twice. Reject the batch and compare every row before and after |
| Shared screen state | Submit from tab A, edit the same screen in B and complete A. Only A's frozen values commit |
| Late refresh | Reverse two responses and repaint. Only the current result affects stored state and display |
| Status polling executes work | Poll an unresolved operation repeatedly with reconciliation paused. Business rows, receipts and effects stay unchanged |
| Duplicate action | Submit the same key concurrently. Observe one operation ID and one execution. Change the payload and verify rejection |
| Preference race | Fail an older save after a newer success. The newer revision survives a reload |
| Lossy conversion | Round-trip false, null, absent, zero, empty text, exact decimals and `9007199254740993` through browser, API and provider |
| Browser-dependent release | Close every browser and race two workers at the due time. Verify one activation. Repeat with revoked approval and verify none |

Test Java rules directly, run HTTP contract tests against a running host and exercise real database transactions with failure injection. Use protocol fixtures for external serialization, transport, parsing, errors and cleanup. Qualify live providers wherever compatibility depends on the product. Run browser journeys with separate authenticated users and the deployed API. Attach results to the applicable FR, NFR and WDES acceptance IDs.

| Release evidence | Pass condition under the specified workload and display profiles |
|---|---|
| Interaction and scale | Read p95 ≤2 s and p99 ≤5 s. Change p95 ≤2 s. First usable screen ≤3 s after a successful response. Input remains responsive during work over 500 ms. Under concurrency, fewer than 1% unexpected failures and zero data leakage |
| Accessibility and layout | Keyboard and manual screen-reader review, visible focus, localized feedback and 200% zoom. No unreachable controls or critical/serious WCAG 2.2 AA-equivalent findings |
| Reliability and output | Zero partial atomic commits. No sustained resource growth over 1,000 failure and cancellation cycles. Large export ≤60 s with at most 1 GB additional memory under the provisional limit |
| Security and operations | Independent penetration test has no open high or critical findings. Trace a request through the operation, provider and worker. Alert on stuck outcomes, failed effects and delayed releases |
| Recovery and service | Host restart ≤5 minutes. Demonstrate platform restore within 4 hours with ≤15 minutes of data loss. Apply approved application database objectives separately. Report monthly availability against 99.9% excluding approved maintenance |

Rehearse configuration rollback separately from software rollback. Retain compatible schemas and operation records across deployments. Stop new work on incompatible versions, drain or safely reclaim worker jobs, restore the previous compatible build and verify outstanding operations before reopening writes. Never replay uncertain changes as part of rollback.

## 7. Decisions and immediate next step

**B1 complete · 21 December 2026.** The [source findings and acceptance cases](controlled/annper-functional-specification.md#332-phase-1-behavior-review-and-acceptance-cases) cover all 18 requirements. Source review resolved 15. Mark Raysmith approved the remaining three under [D-025](controlled/annper-architecture-decisions.md#adr-010--phase-1-behavior-decisions) as Product/domain owner. The production tests remain to be implemented.

| Decision | Approved behavior | Consequence to test |
|---|---|---|
| FR-JOIN-006 · Multiple child matches | Require an explicit policy to reject duplicates, select the first by a stable total order or expand within declared limits. Keep cache refresh separate. | Reordering two matching children must give the same result. Reject a first-match policy without a unique tie-breaker and fail expansion beyond the bound. |
| FR-EXCEL-002 · Detail export | Use the active authorized dataset. Require an explicit report for tree output and use transformed rows for reports. | With order A selected, exporting its lines must not export all orders or lines belonging to order B. |
| FR-CMD-006 · Host configuration | Resolve approved deployment overrides first, environment settings second and administrative defaults last. Enforce mandatory security controls throughout and keep secrets server-side. | Supply three distinct values. Remove the winner twice and check each fallback. Browser inputs cannot change host settings. |

**B2 complete · 21 December 2026.** [ADR-011](controlled/annper-architecture-decisions.md#adr-011--operations-hub-scope) records Mark Raysmith’s approval of the [Operations Hub scope](#b2-operations-hub-scope), ownership, single business write target per mutation and exclusion of legacy helpers from the slice.

**B3 complete · 21 December 2026.** Mark Raysmith approved the [B3 catalogue](#b3-acceptance-catalogue), all 14 acceptance scenarios and `ops-b3.1` fixtures. [Gate B passed](controlled/annper-migration-master.md#gate-b--behavior-decided). Review overdue risks with their owners.

**Technology approved · 23 December 2026.** [ADR-012](controlled/annper-architecture-decisions.md#adr-012--production-technology-and-start-of-production-code) records the Java toolchain (D-008) and the UI framework and design system (D-001). [ADR-013](controlled/annper-architecture-decisions.md#adr-013--postgresql-as-the-first-database) selects PostgreSQL as the first application provider (D-004) and the first platform engine (D-013).

**Display scope approved · 23 December 2026.** [ADR-014](controlled/annper-architecture-decisions.md#adr-014--desktop-and-laptop-layout-for-the-first-release) limits the first release to desktop and laptop displays (D-027). Do not build phone or tablet layouts. Every function must still be reachable at 200% zoom. The first release has Unify's light theme only. The prototype's dark theme is reference only.

**Recovery checks · 26 December 2026.** The [receipt tests](reviews/2026-12-26-gate-c.md#postgresql-receipt-recovery) cover damaged recovery evidence and duplicate dispatch. Platform V2 saves an independent edit count so a status check can detect a shortened receipt after the original request is gone. Older records retain their original identity and require review when the count is unavailable. The platform migration rejected PostgreSQL 18.7 during setup.

**Database decisions · 26 December 2026.** The [platform store and business provider](controlled/annper-architecture-decisions.md#adr-013--postgresql-as-the-first-database) are qualified for D1. The [Operations Hub catalogue and grants](reviews/2026-12-26-gate-c.md#operations-hub-key-review) were exercised on disposable databases under ADR-022.

**Contracts and boundaries · 27 December 2026.** [ADR-023](controlled/annper-architecture-decisions.md#adr-023--first-slice-contracts-and-boundaries) approves the interface versions, compatibility rules and access boundaries for Operations Hub.

**Phase 3 · 27 December 2026.** Mark Raysmith accepted the [slice plan](reviews/2026-12-27-gate-c.md) under [design §35](controlled/annper-modern-web-system-design.md#35-definition-of-implementation-ready) and approved Gate C. D2 and D3 have started.

The [policy compiler](../server/core/src/main/java/dev/mars/annper/release/PolicyCompiler.java)
validates typed application roles, users and screen options. It rejects
ambiguous assignments and foreign references with indexed paths. The
[compiled policy](../server/core/src/main/java/dev/mars/annper/access/ApplicationPolicy.java)
requires an active user and active role. It selects the first authorized
default in the supplied application order, combines active roles and applies
each screen override, including an empty denial. A disabled screen option
stays disabled. The [core tests](../server/core/src/test/java/dev/mars/annper/release/PolicyCompilerTest.java)
exercise these rules independently of HTTP and database storage.

**D2 browser sessions.** The [host](../server/host/src/main/java/dev/mars/annper/host/ServerSessions.java)
uses Quarkus authorization code flow with PKCE and a nonce. The
[shared session store](../server/adapters/src/main/java/dev/mars/annper/adapter/store/postgres/PostgresSessions.java)
checks expiry and revocation for the protected routes. The [two-host test](../server/host/src/test/java/dev/mars/annper/acceptance/BrowserSignInIT.java)
uses signed tokens from a local provider and relays cookies over loopback.
See [sign-in settings](../README.md#browser-sign-in) for deployment assumptions.

**D3 access metadata.** The [policy reader](../server/startup/src/main/java/dev/mars/annper/definition/PolicyDraft.java)
consumes an internal 1.0.0 JSON fragment with application, screen options,
roles and user assignments. It takes the expected application separately.
[Parser tests](../server/host/src/test/java/dev/mars/annper/api/PolicyDraftTest.java)
cover malformed and duplicate input, trailing content, undeclared fields,
incorrect types, foreign references and redacted diagnostics. Parsing a
fragment neither installs nor publishes the resulting policy.

**Published access.** The [session API](../server/host/src/main/java/dev/mars/annper/api/SessionResource.java)
uses the verified subject and one snapshot of the current revision and
definition. It checks the stored digest and validates the connection, read
sources, change targets, key and version fields against the [Operations Hub
catalogue](../server/startup/src/main/java/dev/mars/annper/definition/OperationsHub.java).
Only permitted display options reach the caller. Mark Raysmith renewed
approval under ADR-023 for [API 1.1.0](reviews/2026-12-27-published-access.md#verification)
on successful verification.

**D2 sign-in and business scope.** [Keycloak and Chrome](../server/host/src/test/java/dev/mars/annper/acceptance/KeycloakIT.java)
exercise HTTPS login, cookie protection, published membership and local
logout. The [server](../server/host/src/main/java/dev/mars/annper/api/PublishedAccess.java)
checks the subject, region claim, application and current digest. The
[business policy](../server/core/src/main/java/dev/mars/annper/access/BusinessPolicy.java)
checks fields in projections and query inputs, rejects foreign regional
rows and restricts change commands. The internal tests use the approved
reader and editor roles. As a conservative default, a combined assignment
retains reader restrictions on writes and credit. Review mixed assignments
before enabling data access.

**D3 compilation and admission.** The [internal release service](../server/host/src/main/java/dev/mars/annper/api/DefinitionReleases.java)
normalizes the supported policy and binding sections. It preserves screen
order and sorts unordered grants, roles, assignments, options and users.
It stores only the reviewed digest's canonical content and rechecks the
digest, provider capabilities and revision at activation. [PostgreSQL checks](../server/host/src/test/java/dev/mars/annper/api/PublicationChecks.java)
exercise a lost capability between review and activation. The capability
list is a declared Operations Hub profile. Deployment still requires verification
against the actual provider objects and runtime grants under ADR-022.

**Operations Hub implementation.** [Studio and Workspace](reviews/2026-12-27-operations.md)
now use authenticated routes. The [compiler](../server/startup/src/main/java/dev/mars/annper/definition/HubSchema.java)
resolves both screens and their typed fields, lists and criteria. The
[provider](../server/adapters/src/main/java/dev/mars/annper/adapter/provider/postgres/PostgresHub.java)
scopes queries before filtering and paging. Reviewed drafts, administrator
grants and session termination use the shared platform store. The
[browser journey](../server/host/src/test/java/dev/mars/annper/acceptance/HubJourneyIT.java)
exercises publication, queries, change receipts and provider sign-out.

**Studio approvals.** A configurator can edit screen options. The
[review check](../server/startup/src/main/java/dev/mars/annper/definition/DefinitionReview.java)
compares compiled access with the active version, including user overrides.
Changes to access require a Security reviewer independent of the contributor
and publisher. Rolling back to different users, roles or permissions creates
a draft for review. Other rollbacks take effect on confirmation.
The [worker](../server/host/src/test/java/dev/mars/annper/acceptance/ScheduledPublicationIT.java)
recompiles scheduled drafts using the configured catalogue and checks all
required approvals again. A failed recheck cancels the schedule and clears
the approvals while preserving the active version. Administrators see the
proposer and reason for each grant. Approval, rejection and revocation require
the displayed grant ID, which changes after either replacement or approval.

**D7 recovery.** The API 1.3.0 candidate adds a bounded list and individual
status reads. The host checks the original receipt after sign-in and can
settle a reservation across restarts. The same subject retains status
access after withdrawal. Business data still requires a current publication.

**Worker and coverage.** The [28 December review](reviews/2026-12-28-worker.md)
covers background receipt checks, durable invalidation, scheduled activation
and the expanded UI and server API coverage measurements.

**D8 Workspace and Studio.** The development-only API 1.5.0 candidate adds
revision checks for one saved filter per user on Operations Hub's Daily
Orders screen. A changed definition prevents automatic restoration. A reset
retains the revision so another window cannot recreate an obsolete default.
The [Workspace controls](../README.md#operations-hub-in-workspace) support
keyboard lookup, sorting, removal of collapsed criteria and standalone views.
Studio keeps a draft while switching tabs and uses the existing confirmation
for the save shortcut. Dates and amounts use the session locale, with GBP
and UTC explicit. The interface copy remains in English.

The host returns up to 50 current application or individual notices per
poll. Acknowledgements are per subject and repeatable. The development
scope covers text notifications and dialog notices. Message authoring,
other audiences and other personalization settings remain open.
The [authenticated Chrome journey](../server/host/src/test/java/dev/mars/annper/acceptance/HubJourneyIT.java)
checks first and returning visits, peer refresh, reattachment, lookup
focus and keyboard access. It captures both applications at 1366×768
and 1920×1080 with Chrome zoom at 100%, 125%, 150% and 200%, including
forced colours at 200%. Manual screen reader review and Gate D
acceptance remain open.

On 29 December 2026, `mvn verify -Pcoverage` passed 167 Java tests
and 72 UI tests with no skips. All 10 Operations Hub contract checks
passed separately. V8 measured 95.97% line and 89.04% branch coverage
in the UI. JaCoCo measured 97.31% line and 88.61% branch coverage in
the host API package. The new Workspace resource reached all 42 lines
and 51 of 62 branches. These measurements cover the disposable test
environment with Keycloak, PostgreSQL and Chrome.

**D9 rehearsal.** Run the [release and recovery checks](../README.md#rehearse-deployment-and-rollback),
then the [isolated change profile](../README.md#measure-the-operations-hub-change-profile)
and the [offline scan](../README.md#check-release-dependencies-and-secrets).
Keep the deployment record, package manifest, timings, traces and scan
reports together in the private run directory. A startup failure must
leave the replacement offline. Recovery must restore both programs and
the same evidence within five minutes. This exercises configuration
rollback on V1. Cross-version database recovery remains deferred.

On 29 December 2026 the two clean Linux builds in private run
`d1-d519c51df678` matched across all 268 files. The candidate passed
167 Java, 73 UI and 10 contract tests. Deployment `annper-135e02acd12e`
reached health in 7.358 seconds on first start and 6.790 seconds on
restart. The unsupported store setting stopped the replacement host
before it listened. Restoring the original configuration took 12.561
seconds including shutdown, rejection and data verification, within
NFR-REL-003's five minutes. All three successful starts preserved one
unsettled operation, one provider receipt, a filter revision and an
acknowledgement. Both PostgreSQL services were disposable.

Profile `8144ff5eb1cb` used the verified packages, a local HTTPS host
and two PostgreSQL 19.0 containers. Fifty distinct Keycloak editors
issued 400 single-order reads and 100 atomic 100-row updates after a
separate warm-up. The change p95 was 597.730 ms and the maximum was
622.399 ms. The read p95 was 232.374 ms. The ten-probe averages were
3.448 ms for HTTPS liveness and 0.977 ms for a business database round
trip, including processing. All requests had distinct correlation IDs
in the host log. Each committed change matched a platform operation,
a provider receipt and 100 changed-row records. The final timeout
reached row 100, returned FAILED in 1.140 seconds and left all rows
unchanged with no receipt. This meets the two-second NFR-PERF-003
target for this update workload. Inserts, deletes and the large read
profile were outside this measurement.

Trivy 0.72.0 reported no high or critical matches across 427 UI and
274 Java package entries, and no detected secrets in the scanned
source and logs (private report `security-99b4f355`).

**D9 cleanup.** The [1,000-operation soak](../README.md#test-cleanup-after-failed-changes)
ran against the same verified API 1.5.0 distribution. Profile
`9583a93f98b8` recorded 334 query cancellations, 333 statement timeouts
and 333 constraint failures. The second update failed in every transaction.
Both orders retained their original versions and values, with zero receipts.
All 11 samples showed five platform connections, zero business connections,
seven host temporary files and no PostgreSQL temporary files. Median host
handles fell from 903 to 858. This covers NFR-REL-002 for this failure mix.

**D9 diagnostics.** The development-only API 1.6.0 candidate adds
[support search in Studio](../README.md#find-a-save-in-studio).
The host records the lookup actor, search reference and result category.
The query returns save status, timing, a pseudonymous subject and delivery
state. It cannot impersonate another user, read business values or retry
a save. The worker carries the operation ID and original correlation ID
into receipt and delivery logs. Broader diagnostics for other workloads
and manual speech review remain open for Gate D.

On 29 December 2026, both clean builds in rehearsal `d1-b95ddae379e7`
produced byte-identical packages. All 167 Java tests, 74 UI tests and
10 contract checks passed with no skips. V8 measured 96.10% line and
88.81% branch coverage in the UI. In Chrome, a Support operator found
a customer conflict using the save reference. The API returned at most
20 matches for a shared reference, denied the next lookup after revocation
and returned HTTP 503 without save details when the audit insert failed.
Deployment `annper-a163aedc99ec` passed startup and restart checks.
Recovery from invalid configuration took 12.334 seconds, including
shutdown, rejection of the replacement and verification of stored data.

Cleanup profile `47e89e52f190` repeated the 1,000 failures on API 1.6.0
with the same mix as API 1.5.0. Across all 11 samples the connection and
temporary file counts matched the earlier run. Median host handles fell
from 903 to 858. Both orders kept their original versions and values.
No transaction produced a receipt.

In profile `0dc9117e0768`, 50 editors completed 400 reads and 100
atomic updates of 100 rows each. The read p95 was 182.368 ms. The
update p95 was 438.645 ms and the slowest update took 442.897 ms.
All requests had distinct correlation IDs in the host log. The forced
timeout on row 100 rolled back in 1.104 seconds without a receipt.
Trivy 0.72.0 found no high or critical matches across 427 UI and 274
Java package entries and detected no secrets in the scanned source
or rehearsal logs (private report `security-1527fcf7`).

**Studio and operational escalation · 30 December 2026.**
The [screen editor](../README.md#edit-a-screen-in-studio) supports local
undo and redo, screen selection and field navigation. HubJourneyIT verified
that the selected screen regains focus in List at 1100 CSS pixels and
selecting a field focuses its label at 1101 pixels. The layout table
describes the draft independently of the role-based preview.

The [escalation runbook](../README.md#escalate-an-unconfirmed-save-or-missing-refresh)
separates receipt verification from refresh delivery. HubJourneyIT exercised
the final claim by starting each case at seven prior attempts. A missing
receipt stayed UNKNOWN across worker restart. A blocked refresh on a real
customer save stayed COMMITTED with no delivery event. Both cases stopped
at eight claims and emitted distinct warnings with the original operation
and correlation IDs. No replacement write occurred.

All 77 UI tests passed. V8 measured 96.42% line and 88.78% branch coverage
overall and 27 of 27 lines and 29 of 31 branches in ScreenDesigner.
The Java coverage run passed 165 tests and skipped two shell checks because
the UI was built separately. A direct JUnit run of all 31 WebServerIT tests
passed both checks, bringing the total to 167 distinct passing Java tests.
JaCoCo measured 708 of 726 lines (97.52%) and 598 of 675 branches (88.59%)
in the host API package before the separate rerun.

**Operations Hub API 1.7.0 · development candidate.** The
[Studio preview](../README.md#preview-a-saved-operations-hub-draft)
requires an explicit host setting and the current Configurator grant.
The server checks revision, generation and digest under the Studio lock,
recompiles the saved candidate and substitutes a single synthetic user
for all draft assignments. It uses the catalogue policy to project EU
sample values. It has no business provider, report, command or publication
port. The audit insert and result share a transaction. Studio discards
samples on screen, role or draft changes. Support diagnostics now return
the same delivery status as Workspace, including ATTENTION after eight
unsuccessful claims. No schema change or production release is included.

On 30 December 2026, Chrome displayed the two synthetic orders and
the sample customer. Reader saw no credit limit. Editor saw £500.00.
Five successful preview requests produced five audit entries, left
Studio state unchanged and produced no business operations or receipts.
The API rejected stale revisions, generations and digests, unauthorized
roles, unknown screens, missing CSRF protection and preview after restart
without the development setting.

Across the Maven and targeted JUnit runs, 168 distinct Java tests passed.
The initial run exposed a missing configuration mapping and a Keycloak
startup timeout. The corrected build passed the architecture and settings
checks. The disposable Keycloak readiness allowance increased to 180
seconds. Sign-in and revocation passed separately, as did all 31
WebServerIT checks including the two omitted by Maven with a separate UI
build. JaCoCo measured 729 of 773 host API lines and 614 of 711 branches
without the standalone JUnit runs. DraftPreview covered all 35 lines and
22 branches. All 81 UI and 10 contract tests passed. V8 reported 96.46%
line and 88.42% branch coverage across the UI.

**Operations Hub API 1.8.0 · development candidate.** The optional
[Inventory by product catalogue](../README.md#inventory-by-product)
keeps the approved two-screen catalogue as the default. Studio compiles
the third screen and can preview a synthetic warehouse. The host requires
a product on inventory reads and batches. Only Available can change.
PostgreSQL checks region, product and row version in the update, computes
On hand and records one receipt for all changed rows. Workspace retains
the proposed quantities after a conflict and requires a fresh Save after
review. Status checks reuse the original key without submitting a batch.
The worker verifies the receipt before delivering the inventory refresh.
This uses a disposable business fixture and leaves Flyway unchanged.
Catalogue and API release approval remain open.

On 30 December 2026 the packaged Chrome journeys passed for both
catalogues. A concurrent update to the second warehouse left the first
warehouse at 39, version 1. After explicit review and resubmission the
two quantities were 28 and 11. Chrome held the reply while the second
editor switched to product 2. Its stock stayed at 60, version 1. A
separate save for product 2 and a replay of that request resulted in
three receipts, four changed rows and three worker deliveries across
the whole test. The UK row stayed at 12, version 1. PostgreSQL denied
reserved quantity edits and the adapter refused excessive write grants.
The UI suite passed 87 tests. Inventory covered 97.02% of lines and
90.34% of branches. All 31 packaged web server checks passed separately.

For the manual accessibility review, use a disposable signed-in session
and record the browser, screen reader, zoom and keyboard sequence. Check
that the screen reader announces the selected application and tab, active
filters, row count, order key and sort direction. Open a customer lookup,
type a search, press Escape and confirm the original field is announced.
Check that a cancelled discard retains the draft, the conflict review
distinguishes original, current and proposed values, and an unconfirmed
save announces its reference. Close the original window and recover
navigation in the detached screen. In Studio, switch tabs and confirm the
new heading is announced. At 1100 CSS pixels, choose a screen from List,
check that its title is announced, change it and exercise Undo and Redo.
Return to List and verify the selected item. With preview enabled, switch
roles and confirm the sample count is announced after each preview.
At 1101 pixels, select a
field in the layout and check that its label input receives focus.
Record any unexpected speech and focus location
without copying customer data. Automated scans cannot establish this result.

**Operations Hub API 1.9.0 · development candidate.** The
[business policy](../server/core/src/main/java/dev/mars/annper/access/BusinessPolicy.java)
requires a permitted dataset role, a supported region and an effective
screen grant before a full read. The server filters the layout and applies
a separate field projection to permitted lookups. Workspace asks for
selectors only when a tab needs them. The
[browser journeys](../server/host/src/test/java/dev/mars/annper/acceptance/HubJourneyIT.java)
include Sales-only and Orders-only users and check direct requests as
well as the visible screens. Decisions on proposed and active grants
require the current grant ID. Roll out the matching UI and services together.

The worker has a dedicated receipt reader. Both processes verify
[database privileges](../server/adapters/src/main/java/dev/mars/annper/adapter/provider/postgres/BusinessGrants.java)
at startup. Remote database connections require verified TLS.
[Host settings](../README.md) describe deployment credentials, session
renewal, browser protections and request limits. The 104 UI tests passed,
with 96.37% line coverage and 87.14% branch coverage. Release approval and
production verification remain open.

All three packaged HubJourneyIT cases passed on disposable databases
with Keycloak and Chrome. The Sales-only tab requested just Sales rows.
The Orders-only account could read customer IDs, names and active flags,
while full customer records and employee lookups returned HTTP 403.
Removing an assigned Save command required both Layout and Security
reviews. With only Layout approved, immediate and scheduled publication
both returned HTTP 403. After Security approval and publication, a
rollback restoring Save created a review draft without changing the
published definition or revision.

The combined results cover 191 passing Java tests. The first full run
found an invalid HTTP/2 response header on oversized requests. After
the host fix, WebServerIT verified HTTP 413 over both HTTP/1.1 and HTTP/2.
All 32 cases in that class passed in a separate JUnit run, including the
two shell checks omitted by Maven when the UI is built separately.
The combined JaCoCo report measured 618 of 632 lines and 573 of 646
branches in the host API package. Shared definition classes now belong
to the startup module and are outside that percentage.

The [1 January 2027 rehearsal](reviews/2027-01-01-api-1.9.0-rehearsal.md)
used API 1.9.0 from commit `78556c8`. Both clean builds matched across
271 files. The candidate passed 191 Java tests, 104 UI tests and 10
contract checks in one verification run with no skips. SettingsIT
verified certificates and process-specific credentials on disposable
PostgreSQL instances. Recovery after the host rejected an invalid
configuration took 15.985 seconds, including the stored data checks.
The 50-editor change profile met the two-second target at 614.742 ms
for the 95th percentile. All 1,000 forced failures rolled back cleanly.
The review records the offline scan coverage and the limits of this
same-baseline rehearsal.

**Operations Hub API 1.10.0 · development candidate.** Studio shows how a
draft affects access, confirms the target environment and version, and
can withdraw a published version. The host checks the publication,
draft and schedule together. It keeps the withdrawn definition out of
new requests and requires fresh independent review before republishing.
An authorized user can still check the outcome of earlier saves.

Workspace checks the current session before displaying changes. Orders
and customers retain compatible edits after a caption change. Changes to
field rules require revalidation. Lost permissions clear protected state.
The API serves 50-row pages and rechecks access on conditional reads.
Writes without confirmed delivery bypass the affected cache entries.

The [Operations Hub acceptance record](reviews/2027-01-01-operations-hub-acceptance.md)
maps the 14 cases to automated checks and the outstanding owner reviews.
The 1.10.0 run passed 204 Java tests, 123 UI tests and 10 contract checks.
The 50-editor workload measured a 414.099 ms p95 for 100-row updates.
Separate insert and delete batches passed the two-second target. The
rehearsal rolled back to 1.9.0 on V1 and restored a platform snapshot into
a new database. The large selection covered 10,000 orders with ten fields.

**Remaining acceptance work.** Verify the deployed issuer, ingress and
business objects with their owners. Agree on operational recovery
authority and retention. Complete the manual speech and independent
security reviews, and record the disposition of any remaining case gaps
before Gate D. The measurements above do not establish performance for
100-column datasets or continuous production recovery.

This plan applies the [functional specification](controlled/annper-functional-specification.md), [web system design](controlled/annper-modern-web-system-design.md), [architecture decisions](controlled/annper-architecture-decisions.md) and [migration gates](controlled/annper-migration-master.md) to the requested three-layer architecture. The [first slice backlog](IMPLEMENTATION_PLAN.md#operations-hub-backlog) details D1–D9. This plan changes no controlled decision or approval status.

### D2 threat model for Operations Hub

Protect session identifiers, private order and customer data, application
permissions, approval records and diagnostic events. The host must establish
identity and resolve the current published version before evaluating the
application policy. The checks below remain integration work unless a test
is named.

| Boundary and threat | Required check and evidence |
|---|---|
| Browser to host · forged identity or cross-site change | Submit a different subject and region with an authenticated request. Use only server identity and scope. Reject a state change with a missing or invalid CSRF token before a write. Verify that sign-in renews the cookie and browser scripts cannot read tokens. WDES-026, NFR-SEC-001. |
| Shared sessions · stale rights on a second host | BrowserSignInIT checks passive reads and cross-host revocation. StoreConformance checks idle and absolute expiry. KeycloakIT distinguishes trusted input from focus and synthetic events. Verify store outage handling and client state removal on sign-out and application switch. WDES-017, WDES-026. |
| Browser and network · untrusted requests and framing | WebServerIT checks response headers, request size and throttling. RequestLimiterTest checks concurrent requests and bounded peer state. Verify final HTTPS headers, proxy capacity and per-client limits at the deployed ingress. |
| Scheduled activation · stale permissions | DefinitionReviewTest and ScheduledPublicationIT check effective permissions, compiler and catalogue mismatches, and loss of reviewer authority. PostgresStoreTest checks stale proposal confirmations. |
| Worker to database · excess privileges or unverified connections | OperationsHubTest checks effective grants and rejects writes by the receipt reader. SettingsIT checks process-specific secrets and server certificate verification. Verify production certificates and grants independently. |
| Draft to publication · permissions copied from another application | PolicyCompilerTest rejects foreign references and ambiguous overrides. Publish a role removal and prove the next request loses the option while another application stays unchanged. Exercise rollback and urgent session termination separately. WDES-027. |
| Studio to Workspace · administrative privilege used for business access | Check a Studio-only user against both screens and an editor against Studio. Test self-approval, a revoked approver and attempts to remove the second remaining administrator. Verify the recorded decisions. WDES-028. |
| Host to provider · UI grants used to bypass data scope | Recheck the command, dataset, fields and row scope on the server. Reuse an allowed screen option with a UK record as an EU editor. Refuse the change and preserve the row version. Omit hidden credit from reads, lookups and exports. WDES-003. |
| Worker and support · stale jobs or sensitive diagnostic output | HubJourneyIT checks save lookup permissions, audit records for hits, misses and denials, redaction on audit failure and worker correlation during recovery. WebServerIT covers request summaries. Recheck authority at execution and deny a revoked job before business effects. WDES-003, NFR-OBS-001, NFR-SEC-003. |

### A1 reference verification

**21 December 2026 · Read-only comparison by Codex · [Gate A passed](controlled/annper-migration-master.md#gate-a--reference-baseline-trustworthy)**

The two [reviewed source trees](controlled/annper-migration-master.md#91-evidence-root) matched the [inventory](../baseline/legacy-file-inventory.csv) and [checksum list](../baseline/legacy-source.sha256). No legacy code was built or run. The committed baseline was left intact.

| Check | Observed result |
|---|---|
| Files | 220 of 220 core and 80 of 80 GUI files matched by relative path, extension, size and SHA-256. No missing or extra files under the baseline generator's selection rules |
| Reconstructed manifest | `fc29779b9588a41cb9da10c486f1f0b35ca2108baf50fb8892086587ee320027` matched the recorded identity |
| Specification references | 93 exact source references checked, zero missing paths or invalid line ranges |
| Catalogue | All 16 project manifests and 18 dependency families are represented in the [component and dependency register](controlled/annper-migration-master.md#10-reference-catalog-pointers) and functional specification §§37–38. D-011 remains approved. Document control §7 names all eight owners |

**Project selection.** The approved primary GUI, client, server, controls and interfaces projects resolve all 28, 22, 20, 15 and 9 source members respectively. The two nested client variants have 11 unresolved member links in the standard project and 10 in the older build. This supports excluding both copies. The standard GUI uses `ERR_ON = 0`, while the standard client and both server projects use `ERR_ON = -1`.

| ADR-009 review point | Source evidence and consequence |
|---|---|
| Dynamic parameters | At line 1104 of `CAppServer.cls`, the shared copy projects the sequence with the set ID. The server copy places the sequence in the table list. Use the shared projection for DEF-018 characterization |
| Inactive connection | The server's `CDB.cls` line 489 guards helper creation at 491. The shared branch lacks that guard. Verify no session starts for an inactive connection |
| Service result | Server `CDB.cls` stops at 1452 and ends the function at 1548 without assigning the result of the call at 1546. The shared assignment at 1527 remains a repair candidate pending D-019 and integration evidence |
| Startup | `MainWindow.frm` line 880 passes an argument. The backup helper at line 537 takes none. Leave command precedence for Gate B |
| Display options | `modMainGUITemplate.bas` lines 21 and 23 define separate positions 7 and 9. `frmGDGeneric.frm` uses them separately at 4207, 6416 and 6498. Cover all four combinations under FR-TOOL-007 and FR-GRID-009 |

To repeat the check, set `LEGACY_SOURCE_ROOT` to the reviewed core directory and run both commands from the repository root. Require `SourceReferenceCheck` to report `run`. A source difference reopens the affected selection for review.

```powershell
pwsh -NoProfile -File scripts/documentation/Test-LegacyBaseline.ps1
pwsh -NoProfile -File scripts/documentation/Test-Documentation.ps1
```

## Operations Hub backlog

**User outcome.** A configurator publishes two screens. An authorized editor opens **Daily work → Order register**, chooses a customer, saves an order and sees the server key and audit stamp. A customer edit survives a concurrent update and an interrupted reply. A reader sees only permitted fields. Support can determine the actual result of a save after a restart.

Scope and fixtures were completed in Phase 1. D1 supplied the Phase 2 foundation and Gate C evidence. The six owners accepted the Operations Hub plan on 27 December 2026. Work IDs such as D1 below are local to this plan. Hyphenated IDs such as D-001 refer to the controlled decision register.

### B2 Operations Hub scope

**21 December 2026 · Approved under ADR-011.** The [owner register](controlled/annper-document-control.md#7-approval-record)
names Mark Raysmith for product, database and migration responsibilities.
The sample's application label and draft author are illustrative. They confer
no production ownership or access.

| Decision | Approved boundary | Accountable role |
|---|---|---|
| First application | Mark Raysmith owns Operations Hub (`ops`) in the Business Operations group. The initial Workspace route is Daily work → Order register. Customer records is the second screen and the order customer picker can open it. Studio authors, reviews, publishes and rolls back this application. | Product/domain owner |
| Isolation | Use Risk & Controls (`risk`) only as a separately permissioned test application. Omit its routes, actions, connections, users and data from the production package. | Product/domain owner |
| D-021 | Operations Hub permits a single business write target per mutation on `ops-db`. No dual-source definitions. Require a separate scope decision and qualified atomic recovery before any later application uses dual writes. | Product/domain, database and migration owners |
| D-019 | Admit no legacy helper contracts for the two-screen slice. Keep platform-wide extension decisions open for later use cases. | Migration technical lead |

**Dependency review.** The two screen bindings in the [reference metadata](../prototype/config/studio-metadata.js)
lead to four DataClasses and six value lists. Only orders and customers allow
mutations. A DataClass and a value list can share a name. Resolve references by
kind and ID so the static region list cannot pull in the regional hierarchy.

| Entry point | Required reads and bindings | Permitted business writes |
|---|---|---|
| Order register | `orders-view`, customer and product lookups, `regions` and `order-status` lists | Insert, update and logically delete through `orders-table` |
| Customer records | `customers-query`, employee lookup, `regions` and `segments` lists | Insert, update and logically delete through `customers-table` |
| Lookup controls | The `customers`, `products` and `employees` lists resolve to their authorized query projections. Products and employees use `products-view` and `employees-view`. | None through lookup endpoints. Editing a customer requires a separate authorized customer change. |

Keep the other five sample Operations Hub screens out of the first slice.
Author editor and reader grants only for orders and customers. Apply region
scope to orders and suppress customer credit for readers in every projection.
The approved slice defers the optional `order-export` report and printing to E7.
Omit their commands and reject direct requests in the first slice.

**Transaction boundary.** A single business target still requires atomic
version checks, generated keys, logical deletion, outcome evidence and durable
effect recording. The platform store holds configuration and sessions.
Its operation record alone cannot prove an application commit. Test recovery
against the selected business provider under WDES-020 and WDES-021.

**Extension review.** The [four legacy contracts](controlled/annper-functional-specification.md#24-external-extension-contracts)
have no required caller in this slice. Java handles validation and typed field
bindings. The customer read procedure is a registered provider operation.
Neither it nor the lookups require a function helper, validation helper,
Simple Service or database helper. Reject undeclared helper references during
compilation. Provider selection, physical schema and access credentials remain
separate decisions under D-004 and D-010.

| B3 fixture scenario | Required observation |
|---|---|
| Scope and isolation · AT-WDES-023, AT-WDES-027 | Publish the two screens. Verify excluded routes and lookups are inaccessible by direct request. Change the test application's roles and verify Operations Hub data, digest and grants remain unchanged. |
| Write admission · AT-FR-DC-004, AT-WDES-024 | Attempt a second write target or dual-write flag. Reject the candidate before activation or mutation. Verify zero provider writes and an unchanged active digest. |
| Extension admission · AT-WDES-004 | Supply one unsupported reference for each helper family. Reject each at its definition path without invoking it. Verify the approved customer query still compiles. |
| Least privilege · AT-FR-ACC-008 | A reader cannot write or obtain credit through a picker, output or cached result. An authorized editor can save a scoped order. Neither role can write products or employees. |

### B3 acceptance catalogue

**Approved by Mark Raysmith · 21 December 2026 · `ops-b3.1`.**
The [versioned fixture](../tests/fixtures/operations-hub.mjs) defines the
screen fields, logical bindings, lists, commands, role grants, synthetic
subjects, records and expected observations for the 14 cases below. Run
`node --test tests/contracts/Test-OperationsHub.mjs` from the repository root.
The [checks](../tests/contracts/Test-OperationsHub.mjs) verify fixture
consistency and links to controlled acceptance IDs. Browser, API, identity and
provider behavior must be demonstrated in Phase 3.

| Subject or role | Allowed observations and operations | Limit |
|---|---|---|
| Editors `east` and `west` | Read and change EU orders and maintain customers, including credit. Use independent sessions to edit the same record. | No changes to orders outside the subject's scope or to products and employees |
| Readers `visitor` and `observer` | Read UK and EU orders respectively. Browse customers and use permitted lookups. | Omit credit from all results. Deny create, update and delete. Use `observer` to test cache separation from the EU editors |
| Inactive, roleless, unknown or Risk-only subject | No Operations Hub business response | Deny shell, route, direct data access, changes and cached revalidation |
| Studio-only identities | Two platform administrators manage grants with second-person review. The registrar binds objects, security assigns users, the maker edits and publishes, the checker reviews, and support reads redacted diagnostics. | No inherited business access. The maker cannot approve their own change. D-015 requires independent approval for each changed area on the exact candidate |

**Navigation and data rules.** Under `business-operations/ops`, Daily work
opens the orders grid by default and links to the customer form. The customer
picker requests only ID and display name. Exclude inactive customers from new
choices while preserving the existing C43 binding on O52. Only the customer
form may change a customer. Products and employees supply read-only lookups.

Use the fixture field IDs as logical column names unless a mapping is supplied.
Generated fields and audit values are read-only. Editors may set other fields
subject to field rules and server scope. Reject blank required text after
trimming, unknown codes, invalid email syntax, invalid dates and unmapped keys.
Apply the declared defaults on creation. Leave other fields unset until
entered. Optional empty values become null. Preserve false and zero. Validate
both money fields as nonnegative exact decimals with up to 17 integer digits
and two fractional digits. Reject excess precision. Render GBP in en-GB,
dates as day/month/year and instants in the user's zone.

Combine the six optional order criteria with AND. Apply exact codes and
customer ID, inclusive lower date, exclusion of cancelled orders and
case-insensitive text search over order ID and customer name. The customer
procedure is read-only with no application parameters. Enforce projection
and row policy before paging, including in lookups. Use ID as the ordering
tie-breaker. Exclude logically deleted rows. A write increments the version
and invalidates dependent lists, including order customer labels. Reject
customer deletion while live orders reference the customer.

**Messages and administration.** Exercise a scoped notice with required
acknowledgement, a generic notification, customer dataset invalidation,
order screen refresh, polling interval change and session termination.
Send a future notification and a repeated delivery ID. Observe no early or
duplicate delivery. Preserve dirty edits on refresh and clear protected
state on termination. Use cases 01–05 for Studio grants, authoring, review,
publication and rollback. The fixture declares no action procedures or
enabled reports. The customer query is a data read.

The reference versions are Operations Hub `ops` 2026.09.2 and Risk & Controls `risk` 2026.08.3. Observe their behavior and author independent synthetic identities, data and definitions for production tests. Do not import or package prototype fixtures. The production compiler issues the actual definition digest.

| Review input | Extract and reconcile |
|---|---|
| [Studio metadata](../prototype/config/studio-metadata.js) | Application version line, entity IDs, bindings, parameter types, data access, commands, lists, roles, users and report references |
| [Studio fixtures](../prototype/config/studio-fixtures.js) | Example object catalogue, preview datasets, warning rules and grant scenarios. Qualify real provider capabilities separately. |
| [Workspace sample](../prototype/config/workspace-sample.js) | Routes, displayed values, input constraints, scoped rows, lookups, navigation, messages and expected effects |
| [Mockup tests](../tests/contracts/Test-Mockups.cjs) and [journeys](../tests/browser/journeys) | Reuse observable expectations. Replace extracted functions and simulated service events with production APIs, concurrent sessions and controlled integration failures. |

### Data and UI contracts

| Entity | Approved logical input | Production proof |
|---|---|---|
| `orders` | Logical connection `ops-db`, view `orders-view`, target `orders-table`, key `id`, version `version`. Scope `user_region` from the trusted session. Bind optional status and search text. | Page and sort deterministically with a stable key. Apply scope before filtering, counting and paging. Reject an attempt to move a row outside scope. |
| `customers` | `customers-query` procedure, `customers-table` target, same key/version conventions. Account manager uses `employees`. | Return authorized fields only. Keep identifiers distinct from captions. A renamed customer appears on affected order rows after invalidation. |
| Shared read dependencies | `products-view`, `employees-view` and customer lookup. Coded lists `regions`, `segments`, `order-status`. | Recheck lookup authorization, preserve inactive existing values when required, distinguish an empty result from a failed request. |
| Shared write contract | Sample single target, server-generated key, `updated_at` and `updated_by`, logical delete through `deleted_at`. | Prove generated keys, audit values and row counts in the real store. Remove logically deleted rows from subsequent reads and preserve required history. |
| Order register | Read-only ID and updated time. Required customer, region, product, order date, amount, status and owner. Customer picker and browse subscreen. | Preserve date-only `orderDate → order_date`, instant `updatedAt → updated_at` and lossless currency. Check zero, negative and empty amount separately. |
| Customer records | Read-only ID. Required name, segment, region, email, credit limit and account manager. Telephone, active flag, notes and guidance. | Bind `creditLimit → credit_limit` and `accountManager → account_manager`. Confirm sample name/notes limits of 80/400, email rule, nonnegative credit and empty versus zero. |
| Commands and filters | Orders use New, Edit, Save, Delete, Refresh, Filter, Search, GroupBy and Detach. Customers use Previous, Next, New, Save, Delete, Refresh and Detach. | Use stable command keys. Test text, status, region, customer, lower date bound and hide-cancelled criteria. Keep protected scope independent of every visible filter. |

### UI construction and review

Build the shared controls and shells in D1 and complete them in D4, D5 and D8. Match Unify wherever it has the same control. Use the [Workspace journeys](../tests/browser/journeys/20-workspace-orders.cjs), [Studio authoring journeys](../tests/browser/journeys/85-studio-authoring.cjs) and [usability regression cases](../tests/browser/journeys/95-usability.cjs) to review each change with the UI owner.

| Build in order | Mockup details to retain | Review against the running implementation |
|---|---|---|
| Shared controls | Define type, spacing, colors, density, icons and focus styles for Unify's light theme and for forced colors. Share buttons, fields, lookups, menus, dialogs, banners and status announcements. | Inspect normal, focused, disabled, read-only, invalid, busy and empty states. Check names against visible words, reduced motion and keyboard alternatives to dragging. |
| Studio workbench | Keep application, version, editing state and labelled Publish visible. Use the wide list, preview and inspector panes. At ≤1100 CSS px offer List, Preview and Edit. | On both sides of 1100 px and at 200% zoom, select a screen and focus its caption, edit, undo, redo, preview and return to the selected item. Select a page and focus its heading. |
| Workspace shell | Skip link, header, global commands, two-level navigation, personal shortcuts, keyboard-resizable splitter, keyed tabs, contextual dialogs and live status. | Open a permitted deep link, move a shortcut and resize the splitter. Verify server preference persistence across sessions and undo a failed preference update. Protect dirty tabs during navigation, detachment, sign-out and version changes. |
| Grid | Keep the row key visible when scrolling and applied criteria removable when the filter panel closes. | At 1366×768 and 1920×1080, each at 100%, 125%, 150% and 200% scaling, reach the first complete order, scroll to Owner, skip to the first selector, sort, clear no matches and verify count announcement and focus. |
| Record form and picker | Render by group and order with one-column reflow. Connect help and field problems to controls. Offer a named picker and Enter, retain the key separately from the caption. | Navigate and correct errors by keyboard. Escape returns focus without changing the value. Verify Save, Discard and Cancel and prevent a stale lookup response from replacing a later result. |

Keep route-safe state in URLs, unsaved edits in the screen instance and saved layouts, filters and shortcuts in the Preference service. Give each instance its own cancellation scope. Discard superseded read responses, coalesce overlapping refreshes and allow only one save in flight per change set. Compare screenshots and keyboard paths across the full release display matrix and on both sides of the 1100-pixel Studio boundary.

### Approved B3 decisions

1. **Scope and cache.** Bind `user_region` exclusively from the authenticated application's `session.region`. Reject missing scope. A visible region filter can narrow that scope only. For every cached result bind subject, application, definition digest, current policy revision, field permissions, row scope, parameters, paging, sort and locale. Invalidate on relevant writes, policy changes and publication. Reauthorize conditional requests. Apply design §14.7.
2. **Data semantics.** Use the logical types below for fixtures. Set physical types, version generation and database constraints under D-010. Use 50-row pages and the catalogue cache durations as test inputs. Verify each with the selected provider before publication.
3. **Output.** The approved slice has no enabled reports, exports, print commands or registered actions. Test direct refusals. Qualify workbook, printing, retention and the 100,000-row export profile separately in E7.
4. **Approvals.** The demo's Product, Security and Test reviews illustrate the workflow. Bind independent approval for every changed area to the exact candidate under [D-015](controlled/annper-architecture-decisions.md#adr-019--publication-reviews). Keep the D-023 two-person Studio grant procedure separate.

### 2. Ordered delivery backlog

The first three packages establish a working foundation. Once D1 is complete and Gate C has passed, the team can develop D2 and D3 together. D4 brings them together in one published application. Deliver a usable secured read before enabling writes. Prove transactions and recovery in the PostgreSQL adapter during D1, and ship D6 and D7 together.

| ID and lead | Depends on | Deliverable | Demonstration and trace |
|---|---|---|---|
| D1 · Technical and operations | Gate B, ADR-012, ADR-013 | Create the production Maven modules, UI packages and versioned contracts. Build the PostgreSQL store and provider adapters. Provision isolated test resources with separate platform and business databases. | Build and deploy from clean checkout. Reject invalid settings and unqualified engines. Run upgrade, downgrade/recovery, store conformance and provider tests. Supply the Gate C evidence. NFR-BUILD-001, WDES-005, 011, 018, 020, 025. |
| D2 · Security | D1, Gate C | Host OIDC code flow with PKCE, shared server sessions, protected cookie, CSRF, expiry, session termination, policy evaluation and Studio bootstrap. Model threats across browser, host, provider and support access. | No token available to browser script. A revoked session fails on the next request on another instance. A Studio grant cannot open business data. WDES-003, 017, 026–028. |
| D3 · Metadata and database | D1, Gate C | Implement logical store operations and provider catalogue. Parse drafts without executing them, resolve references, validate typed inputs and capabilities, compile immutable bundles and compatibility data. | Identical inputs produce the same digest. Invalid references, unknown options, unsafe substitutions and ambiguous security fail with precise paths. WDES-001, 004, 024–025. |
| D4 · Studio and product | D2, D3 | Author the catalogue with separated responsibilities. Add bounded preview, compare, impact, review, audit, atomic publish, rollback and withdrawal. | Publish from an empty application list. Two competing revisions cannot both activate. Verify the active digest in a separate Workspace session. WDES-007, 019, 022, 027–028. |
| D5 · Workspace and query | D4 | Load authorized shell, routes, definitions, preferences and scoped data. Render grid and form, lookup, commands, dialogs, loading, empty, retry and refused states. Implement bounded cache, forced refresh and conditional responses. | Two users see the correct data and controls. A cached response or 304 cannot bypass access. Render a caption change without a client release. WDES-002, 006, 008, 013, 016, 023. |
| D6 · Change service and provider | D5 | Validate on the server, reserve operation identity, check authoritative versions and exact affected counts, transact changes, record outcomes and durable effects. | Exercise insert, update and logical delete through the browser. Prove rollback, row scope and deduplication in the provider. WDES-005, 011, 020–021. |
| D7 · Workspace and operations | D6 | Implement conflict review, status-only reconciliation, authorized recent operations, durable effect delivery, recovery and support diagnostics. | Drop replies, restart services, reopen the browser and resolve the same operation. Confirm exactly one business change. WDES-012, 017, 020–022. |
| D8 · UI/workflow and test | D5–D7 | Complete keyboard, 200% zoom, localized feedback, tab/window handling, interruption, preference and message workflows. | Review first and returning sessions, manual speech, visual evidence and cross-window recovery. AT-FR-ACC-004, 005, 010, 011, 018 and AT-NFR-ACC-001. |
| D9 · Test and operations | D1–D8 | Deploy the same artifacts to test, measure the change profile, exercise rollback, collect traces and demonstrate runbooks. | Present test results, failures, recovery times, access checks and owner decisions against master §5 Gate D. WDES-010, 012, 018 and AT-NFR-PERF-003. |

### 3. Executable acceptance cases to implement

Use separate test identities, a real provider, an isolated identity environment and disposable data. Run each case with a known initial application digest. Record the resulting operation IDs, audit entries, provider state and browser observations as applicable. Reset between independent cases and preserve state within returning journeys.

### Author, publish and consume

| Case | Exercise | Required observation |
|---|---|---|
| 01 · Studio grants · AT-WDES-028 | Configure at least two bootstrap administrators. Propose a grant for a third person. Try self-approval, approve independently and then revoke. | Pending grants confer nothing. Revocation takes effect on the next request. Enforce the two-administrator floor. No application draft or digest changes. |
| 02 · Draft boundary · AT-WDES-004, AT-WDES-019 | Configurator creates `ops`. Database owner registers `ops-db` and approved objects. Security administrator sets roles and synthetic users. Submit a bad binding, duplicate code and cross-application role. | Validation identifies each path without executing a submitted definition. Runtime cannot use the draft. A separate authorized preview reaches only the isolated preview environment. |
| 03 · Review · AT-WDES-007, AT-WDES-019 | Correct the draft, inspect impact and comparison, resolve warnings, record independent reasons and revalidate. Repeat after edit/undo and after revoking and reissuing a reviewer's grant. | Identical eligible validation retains original approvals. Edits and lost eligibility invalidate the affected reviews. Missing reason links to the correct input. Cancel leaves the active version unchanged. |
| 04 · Publication · AT-WDES-022, AT-WDES-027 | Confirm environment, application, version, scope, digest and reason. Publish. Rename Order register in a second draft, preview and republish while another user has a dirty form. | New screens use the new caption and digest. Compatible edits survive. An incompatible edit needs explicit revalidation or discard. A second application's digest, permissions and data remain unchanged. |
| 05 · Withdrawal · AT-WDES-022 | Roll back while a request is admitted, a publication is queued and a form is open. | Known-good configuration and access return together. Block new work against the withdrawn version. Report the admitted transaction accurately, retain status lookup and recheck publication eligibility. Audit the boundary. |

### Read, edit and recover

| Case | Exercise | Required observation |
|---|---|---|
| 06 · Identity · AT-FR-ACC-002, AT-WDES-026 | Sign in as an active editor, reader, absent subject, inactive subject and subject with no active role. Sign out or revoke during use. | Only eligible users start. Record login/logout separately from definitions. Clear sensitive client state and close message channels. A new sign-in can recover authorized unresolved operations. |
| 07 · Authorization · AT-FR-ACC-008, AT-WDES-023 | Use an EU editor and UK reader. Try a restricted order ID, direct change, hidden field, removed command, stale policy and another user's conditional request. | Editor receives O51 and O52, excluding UK order O53 and deleted order O54. Reader receives no credit limit in records, responses or lookup projections. No unauthorized execution or confirming 304. Exercise combinations and screen overrides. |
| 08 · Orders · AT-FR-ACC-005, AT-FR-ACC-010, AT-FR-ACC-012 | Check O51 shows Harbour Mill and £1,420.05 under en-GB. Filter Confirmed, save, collapse, clear zero matches and remove a saved field in a later publication. | O52 remains for Confirmed. Clearing returns both scoped rows and focus. Stale settings are reported. Check cached read, expiry, forced refresh and invalidation without losing a draft. |
| 09 · CRUD · AT-FR-ACC-011, AT-FR-DML-006 | Add, edit and delete temporary orders and customers. Cancel deletion first. Test zero, one, multiple and indeterminate target counts and a failing row in a 100-row set. | Generated key and stamps match persisted data. Zero expected updates report conflict. Multiple targets roll back the set. An unproved outcome stays indeterminate. No partial commits or reused reservations. |
| 10 · Concurrent changes · AT-FR-ACC-011 | Two editors open C41 at version 4. One changes telephone to 0202 while the other changes credit from £6,000 to £6,600. Then have both edit credit. | Reject the stale version. Preserve independent edits through explicit review and resubmission with the latest version. Show original, latest and proposed values. Enter and Cancel preserve the draft. Test Use latest and Use mine separately, save and refresh. A third intervening update must trigger another version check. |
| 11 · Lost reply · AT-WDES-020 | Interrupt acceptance, then commit acknowledgement, in separate runs. Issue concurrent duplicates and reuse a key with a changed input. Close and sign in again. | Resolve by original key, operation ID or authorized list. No fresh submission while uncertain. Confirm committed or proven non-commit before proceeding. Reject changed input and expired keys. Retain unresolved evidence. |
| 12 · Crash after commit · AT-WDES-021 | Stop delivery after provider commit, restart and redeliver the same event. Check a previously cached order and a dependent customer label. | Durable intents recover under stable IDs. The committed write stays committed. Bypass unprovably fresh data, reconcile invalidation and avoid duplicate business effects. |
| 13 · Interaction · AT-FR-ACC-004, AT-NFR-UI-001, AT-NFR-ACC-001 | Use the desktop parts of W7, W13 and S8 with keyboard and screen reader. Exercise 200% zoom, picker Escape, skip to rows, undo, preview, release readiness and closing the opener of a detached window. | Preserve row identity and visible controls, trap and restore focus, announce status accurately, and recover navigation in the remaining window. Capture speech separately from browser semantics. |
| 14 · Operational failure · AT-FR-ACC-018, AT-NFR-OBS-002 | Interrupt connectivity, fail a query, expire a session and withdraw a definition. Ask support to diagnose from the displayed reference. | Isolate the affected screen. Keep drafts only while permitted. Never queue offline writes. Support can determine actor, operation, provider, duration and outcome from redacted evidence. |

### 4. Review packet

Attach the approved catalogue, fixtures, threat model, versioned contracts, generated test-ID mapping, browser and provider results, access matrix, recovery traces, performance measurements, deployment manifest and rollback record. Keep unresolved findings visible with an owner and disposition. Link to the [original usability review](reviews/2026-12-19-usability/index.html) and [regression design](TECHNICAL_DESIGN.md#browser-verification) for comparison.

**Acceptance demonstration.** Start clean, grant access, author, approve, publish, sign in, change data, interrupt a response, recover after restart, republish and roll back. Ask the reviewer to verify the active digest and the persisted row at each boundary. Configuration rollback must leave previously committed business data intact.

## UI acceptance register

Record desktop screen-reader observations, review findings with the affected owners and repeat the checks on the packaged application. Use the [browser verification cases](TECHNICAL_DESIGN.md#browser-verification).

**Goal.** A component can display every supported state and report input with only frozen display data and an event collector. The same workflow can finish without a browser. All state changes, policy decisions and external effects have named owners and independent tests.

### How to deliver

The [M01 baseline](reviews/2026-12-20-modularity/baseline.md) and [M02 test bridge](reviews/2026-12-20-modularity/test-bridge.md) are in place. The [M03 experiment](../spikes/modularity/README.md) now runs. All twelve M04–M15 packages have [local code and evidence](reviews/2026-12-20-modularity/spike.md). Production acceptance remains open. Checked boxes below record observed work at the stated boundary. M numbers are local work IDs. D1–D9 and E1–E9 refer to the existing delivery plans. Keep the [migration master](controlled/annper-migration-master.md) gates and [readiness review](controlled/annper-modern-web-system-design.md#35-definition-of-implementation-ready) in force.

| Order | Deliverable | Completion point |
|---|---|---|
| 1 · Reference and contracts | M01, M02, then M03. Agree intents, ownership and failure cases. Demonstrate the boundary in the shared UI packages in D1. | Baseline and test bridge before any file moves. ADR-012 fixes the framework and host. |
| 2 · Shared foundation | M04 and M05. Draft contracts early. Establish production packages and checks in D1. Use D2 and D3 for authoritative identity, store and compiler dependencies. | A field and dialog render in isolation. A refused request discloses no protected value. |
| 3 · First publication | M06 shell contract, M13 and M14 for D4. Limit the first candidate to the two planned screens and their dependencies. | Studio authors, previews and activates the reviewed candidate. |
| 4 · Workspace slice | M06–M08 for D5, M09 for D6, M10 for D7. Finish the applicable M04, M06 and M12 cases for D8. Run M15 at D9. | Order and customer journeys, session isolation and real recovery pass together. |
| 5 · Remaining scope | Extend M05–M10 and M13–M14 as required by E1–E4. Complete M11 and M12 for E5–E7. Repeat M15 for each admitted adapter and store under E8–E9. | All admitted families and Studio pages have evidence. Unapproved commands stay absent from candidate definitions. |

For each move, identify the source range, its replacement module, a public behavior test and the obsolete path to remove. Characterize first, move one responsibility, switch one entry point, run parity and delete the superseded wiring. Preserve the reference demo. A production-only module need not be backported into the reference HTML. Record intentional differences, especially where a stand-in simulates authority or time.

### Foundation

### M01 · Record the baseline and open decisions

**Lead** Test and product · **Depends on** source review · **Evidence** WDES-002, 013, 018

- [x] Match the [inventory](reviews/2026-12-20-modularity/ui-modularity.md) to the working tree. Recheck changed ranges and record the commit or working snapshot used for comparison. Capture runner versions, configuration digests, browser matrix, failing cases and screenshots.
- [x] Map W1–W13, S1–S8, configuration variants, combined journey and demo to the slice or an E increment. Confirm sample differences in the [slice catalogue](IMPLEMENTATION_PLAN.md#operations-hub-backlog) including scope, precision, cache, output and review policy.
- [x] Turn the [eight reproduced cases](reviews/2026-12-20-modularity/ui-modularity.md#reproduced-behavior) into repeatable regression tests. Mark each expected failure against the current implementation and require the corrected behavior in the replacement.
- [x] **Pass when** each surface and high-priority finding has a named owner, baseline example and expected outcome. Distinguish reproduced behavior from static risks and unresolved product decisions.

[M01 evidence and comparison matrix](reviews/2026-12-20-modularity/baseline.md) · [Eight executable cases](../tests/contracts/modularity.cjs). The reference run reports eight expected failures separately from the 112 passing contracts. Chrome passed all journeys. Edge stopped during date and time entry in S2 and S7. The M02 keyboard change addresses both cases.

### M02 · Make tests independent of inline source layout

**Lead** Test and client engineering · **Depends on** M01

- [x] Catalogue the indentation extractor, inline script anchors, VM contexts and synthetic globals in [Test-Mockups](../tests/contracts/Test-Mockups.cjs). Provide a public test entry for each extracted responsibility. Keep legacy assertions running during migration. Reuse the same data and compare observable outcomes.
- [x] Change the configuration-copy harness to include any newly required local scripts. Preserve missing and altered configuration cases. Keep browser locators tied to visible controls and accessible names.
- [x] **Pass when** a moved or reformatted pilot function still passes its behavior cases, an intentional behavior fault fails, and no migrated case relies on function source text. Retire each extraction helper only after its final consumer has moved.

[M02 evidence and fixture catalogue](reviews/2026-12-20-modularity/test-bridge.md) · [Validator](../prototype/workspace-validation.js) · [Standalone behavior checks](../tests/contracts/Test-Validation.cjs). The remaining inline extractions live in [reference fixtures](../tests/fixtures/reference.cjs).

### M03 · Establish composition and enforce dependencies

**Lead** Client architecture and build · **Depends on** M02 · **Evidence** WDES-016, 018

- [x] Define the [allowed dependencies](TECHNICAL_DESIGN.md#3-module-boundaries), closed display and intent types, read-only snapshots and owned ports. Bind presenters, views, controllers and adapters in the entry point. Keep the three configuration globals and demonstration controls confined to local assembly.
- [x] Add import graph, source and build-output checks. Prove they reject a view importing a store through a re-export, an ambient fixture read, a view calling storage or transport, a controller touching the DOM and a production build including demo code. Cover dynamic imports. Exercise negative cases in isolated fixtures.
- [ ] **Pass when** a clean production dependency graph excludes all demo paths, the negative cases fail for the expected reasons and the standalone demonstration still opens from the local launcher without a server.

### M04 · Extract presentation primitives and layout

**Lead** UI and accessibility · **Depends on** M03 · **Evidence** WDES-002, 006, 013

- [ ] Separate tokens and shared controls from shell, family, editor, print and demo styles. Extract labelled inputs, lookup, toolbar, More menu, dialogs, banners and live regions. Keep focus, pointer, keyboard, resizing and measurement local. Remove business checks from DOM enhancement.
- [x] Build the component test host around frozen display data and collected intents. Cover loading, empty, busy, disabled, hidden, invalid, read-only, refused, stale, conflict and recovery states where applicable. Include text resembling markup, long translations, focus return and repeated disposal.
- [ ] **Pass when** rendering twice emits no command, the same action by keyboard or pointer emits one equivalent intent, unmount releases handlers and remount preserves the supplied draft. Verify Studio Version visibility, forced colors and reduced motion.

### M05 · Separate policy from display

**Lead** Security, metadata and services · **Depends on** M03, D2–D3 for integration · **Evidence** WDES-003, 016, 017, 023, 026–028

- [ ] Deliver server sessions and a scoped definition and data projection. Move role, row, field, lookup, command and cache decisions behind services. Use one application policy evaluator for production and authorized simulation with distinct inputs. Reauthorize each command and conditional read.
- [x] Separate published application grants from live Studio grants. Exercise independent approval, no self-change, immediate revocation, bootstrap minimum and audit. Ensure actor and support switches are fixture-only.
- [ ] **Pass when** an inactive or role-less user, a crafted command and an out-of-scope lookup all fail closed. Show that restricted customer credit is absent from responses, display data, diagnostics and output. Switch between Operations and Risk, change policy and repeat a conditional read. Verify no cross-application or cross-user reuse.

### Workspace

### M06 · Own shell, commands, navigation and preferences

**Lead** Client application · **Depends on** M03–M05 · **Evidence** W1, W2, W7, W10, W13, WDES-006, 008, 017

- [ ] Bind every menu, toolbar and shortcut to the same stable command key. Replace element context and active-screen fallback with explicit instance and target IDs. Define Save, Discard and Cancel transitions and prompt identity. Bind browser history, detach, preference storage and session effects through ports.
- [ ] Scope settings by subject and application. Serialize saves per setting and keep the newest intended value. Revoke subscriptions and purge private state on sign-out. Recheck the draft guard when a navigation resumes.
- [ ] **Pass when** duplicate tabs and detached windows stay independent, Cancel preserves edits, a failed earlier resize save cannot undo a later one, and late callbacks after logout cannot repaint protected data.

### M07 · Coordinate all reads before applying results

**Lead** Client application and query · **Depends on** M06 · **Evidence** W7, W8, W12, WDES-017, 022, 023

- [ ] Replace in-place family loaders with returned values. Apply the [request identity rules](TECHNICAL_DESIGN.md#4-state-and-execution) to definition, page, lookup, detail, validation and refresh. Check success, error and cleanup. Centralize the refresh scheduler and cancellation.
- [ ] **Pass when** request B wins after A finishes last, even if cancellation was ignored. Check rows, changed flags, busy state, selection, error, focus and the next redraw. Repeat with parent change, tab close and reopen, session expiry, withdrawal and two simultaneous lookup fields.

### M08 · Deliver grid, lookup and record reads

**Lead** Workspace and query · **Depends on** M04–M07 and D4 activation for integration · **Evidence** W3, W4, W6, W11, WDES-002, 004, 023

- [ ] Move criteria, search, protected scope, ordering, grouping, count, paging and calculated projections out of widgets. Keep responsive layout and virtualization local. Return permitted labels, options, keys and selection state. Support keyboard selection, clear criteria, subscreen return and authorized refresh.
- [ ] **Pass when** paging and reordering keep stable keys, zero matches differs from failure, duplicate captions select the correct ID and a late picker cannot populate another field. Change one published caption and verify the same renderer picks it up.

### M09 · Implement typed drafts and changes

**Lead** Workspace, change service and database · **Depends on** M08 · **Evidence** W3, W4, W12, WDES-004, 005, 011, 020

- [ ] Replace form scans with input deltas. Own raw text, typed original, draft revision, defaults, dirty comparison, validation and focus target outside the widget. Use exact decimal, date-only and instant codecs. Freeze one versioned submission with a stable token for each changed row.
- [ ] Integrate authorized insert, update and logical delete. Prove exact counts, version conflicts, generated keys, audit values, relationship constraints, provider rollback and durable operation identity. Keep dual writes blocked under D-021 until qualified.
- [x] Reject duplicate target keys and repeated row tokens before applying a batch. Repeat the two deletes of ORD-1041 from the review. Verify rejection, unchanged versions and a byte-for-byte unchanged business snapshot, including ORD-1035. Include update plus delete of the same key and a composite-key junction case.
- [ ] **Pass when** false, zero, null, omitted, empty, invalid dates and a precise amount round-trip according to the defined type. Failed validation preserves typed input. Concurrent changes cannot silently overwrite another user's edit.

### M10 · Reconcile changes and actions independently of the view

**Lead** Change service, operations and client application · **Depends on** M09 · **Evidence** W8, W9, W12, WDES-012, 020–022

- [ ] Replace retained callbacks with serializable operation state. Implement every transition in the [outcome table](TECHNICAL_DESIGN.md#4-state-and-execution). Share the identity and duplicate-payload rules across change, action and other mutations. Keep status read-only.
- [x] Strengthen [RT-12](../tests/contracts/Test-Mockups.cjs#L1691-L1699) in the [replacement protocol suite](../spikes/modularity/test/protocol.test.mjs). Hold settlement separately, poll repeatedly and assert zero business changes. Release settlement independently, restart and recover the same operation. Confirm exactly one commit and one logical effect.
- [ ] **Pass when** a lost response, malformed receipt, cancellation race, key reuse with different input, effect failure and reopen in another session all give accurate outcomes. No blind replay, false failure or stale callback can clear a newer draft.

### M11 · Complete the other families and atomic detail changes

**Lead** Workspace, action service and providers · **Depends on** M07–M10 · **Evidence** W4–W7, W12, E5–E6, WDES-002, 005, 009, 020

- [x] Build Inventory by product from keyed detail drafts. Eliminate DOM scans, rule bypasses and commit callbacks. Delay A's response while B opens the same screen on a different master. Prove the exact submitted values commit to A alone. Fail one version check and verify the entire batch rolls back. See the [packaged browser journey](../server/host/src/test/java/dev/mars/annper/acceptance/HubJourneyIT.java) for the development catalogue.
- [x] Test stale hierarchy detail, expansion restoration and atomic junction edits with distinct add and remove permissions. The [extended development catalogue](../README.md#regional-hierarchy-customer-products-and-sales-performance) uses a read-only regional tree and Unify's checkbox grid for customer products. The [browser journey](../server/host/src/test/java/dev/mars/annper/acceptance/HubJourneyIT.java) checks that an outdated link rolls back both edits and that the successful batch produces one receipt, two changed rows and one refresh.
- [x] Exercise the shared records grid for Risk using an independent [UI test fixture](../ui/tests/workflows.test.tsx). Keep Risk routes and data out of the Operations Hub package. The cross-application session checks in M05 remain separate.
- [ ] Compare the Sales performance chart and table from the same projection. The regional table and period selector are available. The chart presentation awaits a suite design decision.
- [ ] Bind Repricing and any admitted Run limit check to typed action contracts. Exercise validation, confirmation, progress, duplicate submit, cancellation before and after the commit boundary and recovered results.
- [ ] **Pass when** all seven families use the same component boundary, no renderer reads source rows or executes a business rule, and every admitted command has a fixture case and a service-backed test.

### M12 · Move output, messages and support effects to adapters

**Lead** Reporting, operations and browser integration · **Depends on** M05–M07, M10 for durable operations · **Evidence** W5, W8, W11, E4, E7, WDES-009, 012, 022

- [ ] Separate file selection and browser print or download from job creation, format conversion and protected retrieval. Requery authorized results at the requested scope. Use server-owned job status, expiry and withdrawal checks. Release windows, file handles, object URLs and subscriptions.
- [ ] Move message delivery, deduplication, read state, time and diagnostics to their owners. Present redacted support references. Limit D delivery to enabled commands and applicable messages.
- [ ] **Pass when** exported row counts and types match the authorized query across pages, print is readable, expired or revoked files are refused, delayed messages appear once and a failed diagnostic sink leaves the transaction outcome intact.

### Studio

### M13 · Make authoring explicit and preview isolated

**Lead** Studio and metadata · **Depends on** M04–M05 and the shell contract from M06 · **Evidence** S1–S8, WDES-019, 027–028

- [ ] Replace global application swaps and callback checkpoints with named draft operations. Include application, draft, expected revision and entity identity. Scope selection, history and undo/redo. Return diagnostics and allowed commands in projections. Keep live administration in a separate controller.
- [ ] Bind all [Studio destinations](TECHNICAL_DESIGN.md#5-component-allocation) to projected fields and explicit intents. Begin with the two slice screens. Use the shared control contract with bounded preview data and a restricted event sink. Keep connection checks behind a privileged service.
- [ ] **Pass when** edits, undo, redo and denied changes leave the other application untouched. Two editors cannot silently replace the same revision. No preview can call a live write, release, grant, action or report service. Preserve selection and focus across pane changes.

### M14 · Isolate compilation, approval and release

**Lead** Metadata, release and operations · **Depends on** M05, D3 for compiler, M13 for UI integration · **Evidence** S1–S8, WDES-001, 007, 019, 022, 024

- [ ] Run structural and semantic checks, canonicalization, dependency analysis and impact comparison on immutable inputs. Return paths and reasons. Stage import and reject invalid or cross-application references without changing the draft. Prove a late validation result cannot enable Publish.
- [x] Implement digest-bound independent reviews under the approved policy, contributor checks, atomic activation, audit, rollback and withdrawal. Retain valid reviews after identical successful checks. Invalidate on edit. Distinguish publication from live platform grant approval. The [PostgreSQL publication tests](../server/adapters/src/test/java/dev/mars/annper/adapter/store/postgres/PostgresStudioTest.java) exercise competing activations, withdrawal and review eligibility for Operations Hub.
- [x] For E3, move scheduled work to a durable worker. Close all browsers, advance an injected clock and race two workers. Repeat with an edited candidate and a revoked reviewer or scheduler. Record the result and recheck on restart.
- [ ] **Pass when** identical inputs compile identically, unsafe candidates never execute, only an eligible candidate activates once, and Workspace observes the new version through its normal authorized load. Withdrawal stops new execution and preserves permitted status recovery.

### Acceptance and rollout

### M15 · Verify each increment and remove superseded paths

**Lead** Test, accessibility, operations and product · **Depends on** all tasks applicable to the increment · **Evidence** D9, E9, WDES-010, 011, 013, 018, 025

- [ ] Run dependency checks and headless application suites, isolated browser components, protocol tests and full journeys. Use real implementations, controlled protocol fixtures or lightweight purpose-built fakes. No mocking frameworks. Exercise actual serialization, transport, response parsing, failure and cleanup. Run live integration for provider and identity compatibility.
- [ ] Keep [coexistence](../tests/browser/journeys/90-together.cjs) and [guided demo](../tests/browser/journeys/96-live-demo.cjs) evidence separate from the production test. Publish in Studio, read in a different authorized Workspace session, edit an order, interrupt a customer save, restart, recover once and verify audit, durable effects, the reader's restrictions and Risk isolation.
- [ ] Check Workspace and Studio at 1366×768 and 1920×1080, each at 100%, 125%, 150% and 200% scaling. Verify the first row, sticky identifier, clear criteria, count announcement and focus. Check Studio List, Preview and Edit on both sides of 1100 CSS pixels. Include keyboard, manual speech and forced colors.
- [ ] Remove migrated source extraction, direct globals, redundant listeners and superseded paths. Rehearse reverting the feature's wiring and compatible modules without losing an operation or substituting demo data. Recheck the source inventory and link test results, screenshots, traces, incident references and open decisions to the relevant task.
- [ ] **Pass when** every shipped component works with inert inputs alone, every workflow runs headlessly, dependency checks have no forbidden edges, all applicable acceptance cases pass and remaining decisions or exclusions are recorded against the governing gate.

### Repeatable checks

Run production checks from the repository root with [JDK 25, Maven and Docker](../README.md#build-and-run). Maven verifies the UI, Java package boundaries, PostgreSQL store and both packaged programs.

```powershell
mvn -T 1C clean verify
pwsh -NoProfile -File scripts/documentation/Test-Documentation.ps1
```

Run the following reference checks separately from the repository root. Set `ANNPER_BROWSER` for the browser checks. The last four commands run the isolated modularity experiment.

```powershell
node tests/contracts/Test-Mockups.cjs
node tests/contracts/Test-Validation.cjs
node tests/browser/run.cjs --coverage
Set-Location spikes/modularity
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd test
npm.cmd run browser
```

The [browser record](TECHNICAL_DESIGN.md#browser-verification) and [20 December contract results](reviews/2026-12-20-modularity/baseline.md) cover the prototype. Record production results separately, including failed and skipped checks.
