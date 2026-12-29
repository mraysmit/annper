# annper delivery plan — Java server, Java API and production UI

> **Archived 21 December 2026.** Current guidance is in [Production implementation plan](../../IMPLEMENTATION_PLAN.md).

**21 December 2026 · Working plan · Phase 0**

Build annper in three layers. **The Java server owns every business decision and all processing. The Java API exposes those capabilities to clients. Workspace and Studio provide the production browser experience.** A user must be able to close every browser and have an accepted job, scheduled publication or interrupted transaction reach a recoverable outcome.

Deliver the first usable application through all three layers. A configurator publishes **Order register** and **Customer records** in Studio. An editor uses them in Workspace. A reader sees only permitted data. Support can establish the result of an interrupted save after a restart. The same software must render a new published caption without a UI build or a server code change.

## 1. Architecture and build boundaries

Start with a **modular Java application**. Package the core and HTTP API separately and assemble them into one server process. Run background work through a Java worker entry point built from the same core and released with the server. This keeps transactions local to the owning provider and lets scheduled work continue independently of web traffic. The deployment decision can place the worker alongside the server or run it separately.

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

**Target for qualification at Gate C.** Use the shared Java 25 and Quarkus baseline below for the HTTP host and worker, with React and strict TypeScript for both UI entry points. Keep D-001 and D-008 open until the required evidence and approvals are recorded.

| Proposed location | Responsibility | Build rule |
|---|---|---|
| `server/core/` | Java domain types, rules, application services, use-case interfaces and interfaces for external systems | No web framework, transport objects, SQL, drivers or UI dependencies |
| `server/adapters/` | Platform persistence, business database providers, identity, storage and integration implementations | Implement core interfaces. Confine engine and vendor types here |
| `server/api/` | Java endpoints, HTTP request and response types, versioned schema, authentication integration and error translation | Invoke public core use cases. No driver or concrete persistence access |
| `server/host/` and `server/worker/` | Wire dependencies, configuration, health checks, request handling and durable work dispatch | Only these entry points select concrete adapters. Both use the same business services |
| `ui/client/`, `ui/components/` | Generated client and transport wrapper, shared accessible controls and design tokens | Components receive display state and emit user intent. Keep network access in the client |
| `ui/workspace/`, `ui/studio/` | Independently composed applications, navigation and per-view state | Depend on shared UI packages. No cross-application imports or direct provider access |

Create these paths only when implementation begins. Use Maven dependencies and architecture tests to reject cycles, direct API-to-database calls and leakage of framework types into core. Check UI imports, regenerate the client in the build, fail on contract drift and run a compatibility test with the previous supported client. A public contract change must include a migration or versioning decision.

### Shared production baseline · 1

Unify, Unify Query Studio and annper share this target. Each product builds, deploys and owns its data independently. Compare the build manifests and acceptance evidence before claiming implementation parity.

| Area | Common decision |
| --- | --- |
| Architecture | One modular Java application per product. A headless Java core owns rules, policy and transactions. A separate Java HTTP API calls public use cases. The browser handles interaction and presentation. Only the composition root selects concrete adapters. Workers call the same use cases. |
| Java and hosting | Java 25, Maven multi-module build, Quarkus in JVM mode, CDI for wiring, Quarkus REST with Jackson, Quarkus OIDC and SmallRye Health. Keep framework dependencies outside domain logic. |
| Persistence | JDBC behind adapters. Use Flyway for application-owned relational schemas where supported. Keep product data, databases and migration histories independent. |
| API and identity | Same-origin HTTPS under `/api/v1`, SmallRye OpenAPI 3.1, generated TypeScript types, scoped authorization, revision checks, idempotent commands, correlation IDs and structured problems. Use OpenID Connect with the product's approved browser session model. Use authenticated server-sent events for live job progress where required. |
| Browser | React, strict TypeScript, Vite, React Router, Ant Design and its icons. Use Recharts for charts. RTK Query owns cacheable server metadata, Zustand owns shared transient UI state and React owns local edit buffers. Durable state belongs to Java. |
| Client boundary | Generate types with `openapi-typescript`. Centralize Fetch and stream handling in the API client. Validate incoming payloads with Zod. Exclude tokens, credentials and business rows from shared stores, logs and persistent browser storage. |
| Build | Maven installs pinned Node.js and npm with `frontend-maven-plugin`, runs `npm ci`, generates types, checks the contract, runs strict type checking and ESLint, tests and packages Vite assets. Ship the UI with Quarkus. No Node.js runtime in production. |
| Verification | JUnit and Quarkus tests, real databases and protocol fixtures, Vitest, React Testing Library, Java Playwright and axe-core. Verify desktop keyboard use and 200% zoom. Use no mocking framework. Require at least 80% branch coverage separately for frontend API and state code and retain stricter existing gates. |

Start qualification with Query Studio's Quarkus 4.0.1 BOM and the PeeGeeQ Cache frontend toolchain as reference points. Pin the same tested versions in each product's Maven configuration and npm lockfile. Compare resolved versions at release time. Record any exception with its reason, owner, evidence and review date. Preserve product-specific workflows, themes and provider contracts.

### annper qualification

Use this baseline for the Gate C implementation trial under D-001 and D-008. The trial must cover Workspace and Studio with the same components and typed client. Test the Order register and Customer records grid, accessible lookups, role changes, lost acknowledgements, concurrent edits and independent tabs against the real Java host. Demonstrate an authorized caption change without rebuilding the UI.

Retain D-005 server-side OIDC sessions, HttpOnly cookies and CSRF protection. Preserve the provider-neutral boundaries in D-004 and D-013, and allow the Java worker to run independently where required. Keep the prototype and the Node/SQLite experiment isolated from production. This working plan supplies a common candidate for qualification. Only the controlled decision process can record approval or close Gate C.

## 2. Java core and processing

Divide the core by business capability. Each module exposes named use cases and owns its rules and state transitions. Calls between modules use those interfaces. Each persistence adapter implements the transaction and concurrency guarantees its module requires.

| Core module | Decisions and processing owned by Java |
|---|---|
| Identity and access | Resolve the current subject, session, application, roles, data scope and field permissions. Recheck access on every use case, including downloads, status reads and worker execution |
| Studio authoring | Own drafts by application, entity and revision. Validate edits, enforce concurrency, produce differences and impact reports, and isolate preview from live data and effects |
| Compiler and release | Resolve metadata references, check types and provider capabilities, compile immutable versioned definitions, bind review to a digest, publish atomically, schedule, withdraw and roll back |
| Workspace runtime | Resolve an admitted version, filter the shell, navigation, commands and screen definitions for the current user, and enforce version compatibility |
| Query and lookup | Resolve trusted parameters, enforce scope before counts and paging, execute typed filters, sorting, grouping, joins and lookups, and own cache freshness and invalidation |
| Changes and actions | Validate business rules, order parent, child and link changes, enforce row versions, execute registered procedures and actions, control transactions and reconcile outcomes |
| Preferences and messages | Persist revisioned layouts, filters and shortcuts, resolve message eligibility and timing, and record acknowledgements |
| Jobs, output and integrations | Execute reports, charts, cross-tabs, exports, print preparation and approved external exchanges. Own progress, cancellation limits, secure retrieval, expiry and cleanup |
| Audit and support | Record actor, application, version, operation, result and correlation identifiers. Provide authorized diagnostics with sensitive values removed |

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

Use one design system with two distinct workspaces. UI code owns interaction, rendering, accessibility and unsaved input. It may flag input problems immediately. Java validates every submitted value and computes every business result. Production builds exclude sample identities, embedded records, simulated services and browser-driven publication.

| Surface | Required experience |
|---|---|
| Workspace | Authorized deep links, keyboard navigation, independent tabs and detached views, grids, typed forms, scoped lookups, search, commands, conflict review and recent operations |
| Studio | Visible application and revision, catalogue, inspector, undo and redo, path-specific validation, isolated preview, version comparison, review, release history and rollback |
| Shared controls | Consistent typography, density, spacing, focus and contrast. Support light, dark and forced colors, reduced motion, localization, zoom and compact navigation |
| Failure and recovery | Distinct loading, empty, no matches, forbidden, stale, offline, conflict and unknown-outcome states. Explain the safe next action, preserve valid edits and restore focus |

Key each view by application, definition and instance. Cancel superseded reads and check the response generation **before** changing state, focus, messages or display. Guard preference responses by revision. Clear private data on identity or application changes. On publication, check compatibility and guide users through any required reload without silently abandoning drafts. Keep the first release online-only.

## 5. Implementation sequence

The milestones below use the existing A–F gates. D1–D9 are delivery packages. Hyphenated IDs such as D-008 are architecture decisions.

| Order and owner | Work and dependency | Evidence required to advance |
|---|---|---|
| A · Legacy technical and test owners | Verify the read-only reference inventory and component lineage. Resolve D-009 | Recorded source decision and reproducible evidence. Legacy verification remains outstanding |
| B · Product and database owners | After A, freeze Operations Hub behavior, catalogue, fixtures, trusted region mapping, lookup eligibility, field limits, key and version rules, deletion semantics and D-021 scope | Expected results for editor, reader, configurator and independent reviewer. Resolve sample discrepancies before coding |
| C · Technical, UI, security and operations owners | After B, qualify the proposed Java stack, UI controls, API encoding, first engine and provider. Exercise real identity, concurrent updates and lost acknowledgements | Reproducible qualification build, least-privilege environment, versioned contracts and recorded decisions or permitted safe deferrals under design §35 |
| D1 · Platform | After C, establish production packages, migrations, deployment, telemetry and recovery checks | Clean checkout deploys. Complete the implementation-readiness review before D2 and D3 |
| D2 and D3 · Security, metadata and database | In parallel after D1, implement session and policy services, provider catalogue, compiler and store | Revocation works across hosts. Identical inputs yield identical digests. Invalid definitions fail with precise paths |
| D4 · Studio | After D2 and D3, deliver the Java authoring and release services, API and editors together | Publish both screens and their lookups from an empty application list. Race two releases and verify one activation |
| D5 · Workspace | After D4, deliver the authorized shell, definitions, data and lookup services, API, grid and form | Separate sessions see the correct rows and fields. A caption change appears from a newly published definition |
| D6 and D7 · Database and operations | After D5, implement transactional changes, then operation discovery, reconciliation and durable effects | Insert, update and logically delete. Drop a reply, restart, sign in again and establish exactly one change |
| D8 and D9 · UI, test and operations | Complete the workflows after D5–D7, then deploy the same artifacts to test | Keyboard, speech, compact layout, security, performance, recovery and rollback evidence passes Gate D |
| E · Capability owners | Expand the proven path across the approved catalogue | Each capability passes core, API, provider and browser acceptance before release |
| F · Operations and release owners | Rehearse restoration, decide environment promotion and user scope under D-024, approve and deploy immutable artifacts | Signed release record, observed service levels, support ownership and exercised rollback |

### Gate D demonstration

Start with empty platform storage and a seeded business database. Author both screens, customer, product and employee lookups, and the region, segment and order status lists. Publish with distinct identities. In a separate Workspace session, filter scoped orders, select a customer and save an order. Verify the generated key and audit stamp. Try to read customer credit as a restricted reader and access a second application without permission, including through conditional requests. Verify the server withholds both.

Edit the same customer in two sessions. Resolve a stale version explicitly. Drop the successful save response, restart the service and recover its result. Publish a caption change with all browsers closed at the scheduled time. Reopen Workspace, verify the version, then roll the configuration back. Confirm that committed customer data and operation history survive.

### Gate E expansion

Use the [journey mapping](../../reviews/2026-12-20-modularity/baseline.md) to select regression cases for each package.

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

Carry forward the [M01–M15 scenarios](TASKS-2026-12-20-ui-modularity.md), [source review](../../reviews/2026-12-20-modularity/ui-modularity.md) and [experiment results](../../reviews/2026-12-20-modularity/spike.md) as test inputs. Keep the prototype and Node/SQLite experiment isolated. Their passing tests establish reference behavior only. Reproduce all eight findings against the delivered layers.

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
| Accessibility and layout | Keyboard and manual screen-reader review, visible focus, localized feedback, zoom and compact layouts. No unreachable controls or critical/serious WCAG 2.2 AA-equivalent findings |
| Reliability and output | Zero partial atomic commits. No sustained resource growth over 1,000 failure and cancellation cycles. Large export ≤60 s with at most 1 GB additional memory under the provisional limit |
| Security and operations | Independent penetration test has no open high or critical findings. Trace a request through the operation, provider and worker. Alert on stuck outcomes, failed effects and delayed releases |
| Recovery and service | Host restart ≤5 minutes. Demonstrate platform restore within 4 hours with ≤15 minutes of data loss. Apply approved application database objectives separately. Report monthly availability against 99.9% excluding approved maintenance |

Rehearse configuration rollback separately from software rollback. Retain compatible schemas and operation records across deployments. Stop new work on incompatible versions, drain or safely reclaim worker jobs, restore the previous compatible build and verify outstanding operations before reopening writes. Never replay uncertain changes as part of rollback.

## 7. Decisions and immediate next step

**Begin with Gate A.** The legacy technical owner and test owner must verify all 300 inventory entries against the reviewed snapshot and record D-009. Review overdue items with the owners in the [risk register](../../controlled/annper-migration-master.md#6-risk-register). The product and database owners can prepare the two-screen catalogue and expected results in parallel.

**Before Gate B**, resolve the 18 functional requirements marked `RUNTIME-VERIFY` or `DOCUMENT CONFLICT`. Record the evidence, decision, owner, date and corresponding acceptance test. Confirm the first application, the role of Risk & Controls as a fixture or release candidate and write targets (D-021). Approve the [application catalogue](../../controlled/annper-functional-specification.md#342-specification-per-authored-application) and versioned fixtures, then estimate the delivery packages. Settle application database policy (D-010) before physical database design and extension scope (D-019) before implementing adapters.

At Gate C, record the Java toolchain (D-008), UI framework and design system (D-001), first application provider (D-004) and first platform engine (D-013). Verify the approved interactive identity model (D-005). Record decisions or permitted safe defaults for transport, hosting, encoding, infrastructure, publication approval and connectivity (D-002, D-003, D-007, D-014–D-016). Production scaffolding follows Gate C.

This plan applies the [functional specification](../../controlled/annper-functional-specification.md), [web system design](../../controlled/annper-modern-web-system-design.md), [architecture decisions](../../controlled/annper-architecture-decisions.md) and [migration gates](../../controlled/annper-migration-master.md) to the requested three-layer architecture. The [first slice backlog](PLAN-2026-12-19-first-production-slice.md) details D1–D9. This plan changes no controlled decision or approval status.
