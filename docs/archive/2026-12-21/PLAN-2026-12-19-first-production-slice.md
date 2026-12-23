# First production slice · Operations Hub

> **Archived 21 December 2026.** Current guidance is in [Operations Hub backlog](../../IMPLEMENTATION_PLAN.md#operations-hub-backlog).

**19 December 2026 · Proposed backlog for Gate B review and Phase 3 delivery**

[Production implementation plan](PLAN-2026-12-21-java-server-api-ui.md) · [Readiness conditions](../../controlled/annper-modern-web-system-design.md#35-definition-of-implementation-ready) · [Gate D](../../controlled/annper-migration-master.md#gate-d--vertical-slice-proven)

**User outcome.** A configurator publishes two screens. An authorized editor opens **Daily work → Order register**, chooses a customer, saves an order and sees the server key and audit stamp. A customer edit survives a concurrent update and an interrupted reply. A reader sees only permitted fields. Support can determine the actual result of a save after a restart.

Use this backlog to prepare scope and fixtures in Phase 1. Establish the production foundation after Gate C. Before D2 and D3, complete the design §35 review and obtain product, security, database, UI/workflow, operations and test owner acceptance. Work IDs such as D1 below are local to this plan. Hyphenated IDs such as D-001 refer to the controlled decision register.

## 1. Proposed catalogue for owner review

The sample versions are Operations Hub `ops` 2026.09.2 and Risk & Controls `risk` 2026.08.3. Use their definitions and rows to construct synthetic tests. The production compiler issues the actual definition digest. Keep a second application fixture for isolation even if the release contains only Operations Hub.

| Review input | Extract and reconcile |
|---|---|
| [Studio metadata](../../../prototype/config/studio-metadata.js) | Application version line, entity IDs, bindings, parameter types, data access, commands, lists, roles, users and report references |
| [Studio fixtures](../../../prototype/config/studio-fixtures.js) | Example object catalogue, preview datasets, warning rules and grant scenarios. Qualify real provider capabilities separately. |
| [Workspace sample](../../../prototype/config/workspace-sample.js) | Routes, displayed values, input constraints, scoped rows, lookups, navigation, messages and expected effects |
| [Mockup tests](../../../tests/contracts/Test-Mockups.cjs) and [journeys](../../../tests/browser/journeys) | Reuse observable expectations. Replace extracted functions and simulated service events with production APIs, concurrent sessions and controlled integration failures. |

### Data and UI contracts

| Entity | Proposed authoring input | Production proof |
|---|---|---|
| `orders` | Logical connection `ops-db`, view `orders-view`, target `orders-table`, key `id`, version `version`. Scope `user_region` from the trusted session. Bind optional status and search text. | Page and sort deterministically with a stable key. Apply scope before filtering, counting and paging. Reject an attempt to move a row outside scope. |
| `customers` | `customers-query` procedure, `customers-table` target, same key/version conventions. Account manager uses `employees`. | Return authorized fields only. Keep identifiers distinct from captions. A renamed customer appears on affected order rows after invalidation. |
| Shared read dependencies | `products-view`, `employees-view` and customer lookup. Coded lists `regions`, `segments`, `order-status`. | Recheck lookup authorization, preserve inactive existing values when required, distinguish an empty result from a failed request. |
| Shared write contract | Sample single target, server-generated key, `updated_at` and `updated_by`, logical delete through `deleted_at`. | Prove generated keys, audit values and row counts in the real store. Remove logically deleted rows from subsequent reads and preserve required history. |
| Order register | Read-only ID and updated time. Required customer, region, product, order date, amount, status and owner. Customer picker and browse subscreen. | Preserve date-only `orderDate → order_date`, instant `updatedAt → updated_at` and lossless currency. Check zero, negative and empty amount separately. |
| Customer records | Read-only ID. Required name, segment, region, email, credit limit and account manager. Telephone, active flag, notes and guidance. | Bind `creditLimit → credit_limit` and `accountManager → account_manager`. Confirm sample name/notes limits of 80/400, email rule, nonnegative credit and empty versus zero. |
| Commands and filters | Orders use New, Edit, Delete, Refresh, Filter, Search, GroupBy, Excel, Printer and Detach. Customers use Previous, Next, New, Save, Delete, Refresh and Detach. | Use stable command keys. Test text, status, region, customer, lower date bound and hide-cancelled criteria. Keep protected scope independent of every visible filter. |

### UI construction and review

Build these components in the D-001 spike and carry the selected approach into D4, D5 and D8. Use the [Workspace journeys](../../../tests/browser/journeys/20-workspace-orders.cjs), [Studio authoring journeys](../../../tests/browser/journeys/85-studio-authoring.cjs) and [compact regression cases](../../../tests/browser/journeys/95-usability.cjs) to review each change with the UI owner.

| Build in order | Mockup details to retain | Review against the running implementation |
|---|---|---|
| Shared controls | Define type, spacing, colors, density, icons and focus styles for light, dark and forced colors. Share buttons, fields, lookups, menus, dialogs, banners and status announcements. | Inspect normal, focused, disabled, read-only, invalid, busy and empty states. Check names against visible words, reduced motion and keyboard alternatives to dragging. |
| Studio workbench | Keep application, version, editing state and labelled Publish visible. Use the wide list, preview and inspector panes. At ≤1100 CSS px offer List, Preview and Edit. At ≤760 px use modal navigation. | At 390, 683 and 960 px, select a screen and focus its caption, edit, undo, redo, preview and return to the selected item. Traverse the drawer both ways. Dismiss to its opener or select a page and focus its heading. |
| Workspace shell | Skip link, header, global commands, two-level navigation, personal shortcuts, keyboard-resizable splitter, keyed tabs, contextual dialogs and live status. Use a drawer on narrow displays. | Open a permitted deep link, move a shortcut and resize the splitter. Verify server preference persistence across sessions and undo a failed preference update. Protect dirty tabs during navigation, detachment, sign-out and version changes. |
| Compact grid | At height ≤650 or width ≤760 CSS px, collapse summary cards and move secondary commands under More. Keep the row key visible when scrolling and applied criteria removable when collapsed. | At 911×512, 960×540 and 683×384 check the first complete order, scroll to Owner, skip to the first selector, sort, clear no matches and verify count announcement and focus. |
| Record form and picker | Render by group and order with one-column reflow. Connect help and field problems to controls. Offer a named picker and Enter, retain the key separately from the caption. | Navigate and correct errors by keyboard. Escape returns focus without changing the value. Verify Save, Discard and Cancel and prevent a stale lookup response from replacing a later result. |

Keep route-safe state in URLs, unsaved edits in the screen instance and saved layouts, filters and shortcuts in the Preference service. Give each instance its own cancellation scope. Discard superseded read responses, coalesce overlapping refreshes and allow only one save in flight per change set. Compare screenshots and keyboard paths on both sides of each breakpoint as well as the full release display matrix.

### Resolve these sample differences before freezing the fixture

1. **Scope and cache.** The hidden Workspace criterion mentions `session.dataScope`, while Studio uses `session.region` for `user_region`. Specify the trusted mapping once. The sample customer cache lists only application scope despite the reader's credit restriction. Require proof of complete cache isolation before compilation succeeds. Include definition, policy, data scope, parameters, paging and other result-affecting context under design §14.7.
2. **Data semantics.** Confirm physical types, precision, version generation, audit projections, uniqueness, referential rules, lookup eligibility and logical deletion under D-010. Record where validation lives and how a stale or missing version fails. Treat the sample 50-row pages and 30/60-second order/customer cache durations as fixture values for review.
3. **Release scope.** Decide which report and print commands can be enabled for Gate D. For any enabled command include the full permission, lifecycle and output checks. Suppress unimplemented commands in the candidate definition. The sample `order-export` limit is 50,000 rows. Use a separately authorized 100,000-row test definition for NFR-PERF-004 in E7.
4. **Approvals.** The demo's Product, Security and Test reviews illustrate the workflow. Configure the approved D-015 rules and independent identities for production. Keep the D-023 two-person Studio grant procedure separate.

## 2. Ordered delivery backlog

The first three packages establish a working foundation. Once D1 is complete the team can develop D2 and D3 together. D4 brings them together in one published application. Deliver a usable secured read before enabling writes. Design the transaction and recovery proof with the provider spike and ship D6 and D7 together.

| ID and lead | Depends on | Deliverable | Demonstration and trace |
|---|---|---|---|
| D1 · Technical and operations | Gate C | Carry the pinned build and versioned contracts into production packages. Provision isolated integration resources with separate platform and business schemas. | Build and deploy from clean checkout. Reject invalid settings and unqualified engines. Run upgrade, downgrade/recovery and store conformance. Complete the readiness review. NFR-BUILD-001, WDES-018, 025. |
| D2 · Security | D1 | Host OIDC code flow with PKCE, shared server sessions, protected cookie, CSRF, expiry, session termination, policy evaluation and Studio bootstrap. Model threats across browser, host, provider and support access. | No token available to browser script. A revoked session fails on the next request on another instance. A Studio grant cannot open business data. WDES-003, 017, 026–028. |
| D3 · Metadata and database | D1 | Implement logical store operations and provider catalogue. Parse drafts without executing them, resolve references, validate typed inputs and capabilities, compile immutable bundles and compatibility data. | Identical inputs produce the same digest. Invalid references, unknown options, unsafe substitutions and ambiguous security fail with precise paths. WDES-001, 004, 024–025. |
| D4 · Studio and product | D2, D3 | Author the catalogue with separated responsibilities. Add bounded preview, compare, impact, review, audit, atomic publish, rollback and withdrawal. | Publish from an empty application list. Two competing revisions cannot both activate. Verify the active digest in a separate Workspace session. WDES-007, 019, 022, 027–028. |
| D5 · Workspace and query | D4 | Load authorized shell, routes, definitions, preferences and scoped data. Render grid and form, lookup, commands, dialogs, loading, empty, retry and refused states. Implement bounded cache, forced refresh and conditional responses. | Two users see the correct data and controls. A cached response or 304 cannot bypass access. Render a caption change without a client release. WDES-002, 006, 008, 013, 016, 023. |
| D6 · Change service and provider | D5 | Validate on the server, reserve operation identity, check authoritative versions and exact affected counts, transact changes, record outcomes and durable effects. | Exercise insert, update and logical delete through the browser. Prove rollback, row scope and deduplication in the provider. WDES-005, 011, 020–021. |
| D7 · Workspace and operations | D6 | Implement conflict review, status-only reconciliation, authorized recent operations, durable effect delivery, recovery and support diagnostics. | Drop replies, restart services, reopen the browser and resolve the same operation. Confirm exactly one business change. WDES-012, 017, 020–022. |
| D8 · UI/workflow and test | D5–D7 | Complete keyboard, compact layout, zoom, localized feedback, tab/window handling, interruption, preference and message workflows. | Review first and returning sessions, manual speech, visual evidence and cross-window recovery. AT-FR-ACC-004, 005, 010, 011, 018 and AT-NFR-ACC-001. |
| D9 · Test and operations | D1–D8 | Deploy the same artifacts to test, measure the change profile, exercise rollback, collect traces and demonstrate runbooks. | Present test results, failures, recovery times, access checks and owner decisions against master §5 Gate D. WDES-010, 012, 018 and AT-NFR-PERF-003. |

## 3. Executable acceptance cases to implement

Use separate test identities, a real provider, an isolated identity environment and disposable data. Run each case with a known initial application digest. Record the resulting operation IDs, audit entries, provider state and browser observations as applicable. Reset between independent cases and preserve state within returning journeys.

### Author, publish and consume

| Case | Exercise | Required observation |
|---|---|---|
| 01 · Studio grants · AT-WDES-028 | Configure at least two bootstrap administrators. Propose a grant for a third person. Try self-approval, approve independently and then revoke. | Pending grants confer nothing. Revocation takes effect on the next request. Enforce the two-administrator floor. No application draft or digest changes. |
| 02 · Draft boundary · AT-WDES-004, AT-WDES-019 | Configurator creates `ops`. Database owner registers `ops-db` and approved objects. Security administrator sets roles and synthetic users. Submit a bad binding, duplicate code and cross-application role. | Validation identifies each path without executing a submitted definition. Runtime cannot use the draft. A separate authorized preview reaches only the isolated preview environment. |
| 03 · Review · AT-WDES-007, AT-WDES-019 | Correct the draft, inspect impact and comparison, resolve warnings, record independent reasons and revalidate. Repeat after edit/undo and after revoking and reissuing a reviewer's grant. | Identical eligible validation retains original approvals. Edits and lost eligibility invalidate the affected reviews. Missing reason links to the correct input. Cancel leaves the active version unchanged. |
| 04 · Publication · AT-WDES-022, AT-WDES-027 | Confirm environment, application, version, scope, digest and reason. Publish. Rename Order register in a second draft, preview and republish while another user has a dirty form. | New screens use the new caption and digest. Compatible edits survive. An incompatible edit needs explicit revalidation or discard. A second application's digest, permissions and data remain unchanged. |
| 05 · Withdrawal · AT-WDES-022 | Roll back while a request is admitted, a job is queued and a form is open. | Known-good configuration and access return together. Block new work against the withdrawn version. Report the admitted transaction accurately, retain status lookup and check download access again. Audit the boundary. |

### Read, edit and recover

| Case | Exercise | Required observation |
|---|---|---|
| 06 · Identity · AT-FR-ACC-002, AT-WDES-026 | Sign in as an active editor, reader, absent subject, inactive subject and subject with no active role. Sign out or revoke during use. | Only eligible users start. Record login/logout separately from definitions. Clear sensitive client state and close message channels. A new sign-in can recover authorized unresolved operations. |
| 07 · Authorization · AT-FR-ACC-008, AT-WDES-023 | Use an EU editor and UK reader. Try a restricted order ID, direct change, hidden field, removed command, stale policy and another user's conditional request. | Editor receives ORD-1041 and ORD-1036, excluding ORD-1042. Reader receives no credit limit in data or outputs. No unauthorized execution or confirming 304. Exercise combinations and screen overrides. |
| 08 · Orders · AT-FR-ACC-005, 010, 012 | Check ORD-1041 shows Alpine Systems and £31,500.00 under the sample locale. Filter Confirmed, save, collapse, clear zero matches and remove a saved field in a later publication. | ORD-1036 remains for Confirmed. Clearing returns both scoped rows and focus. Stale settings are reported. Check cached read, expiry, forced refresh and invalidation without losing a draft. |
| 09 · CRUD · AT-FR-ACC-011, AT-FR-DML-006 | Add, edit and delete temporary orders and customers. Cancel deletion first. Test zero, one, multiple and indeterminate target counts and a failing row in a 100-row set. | Generated key and stamps match persisted data. Zero expected updates report conflict. Multiple targets roll back the set. An unproved outcome stays indeterminate. No partial commits or reused reservations. |
| 10 · Concurrent changes · AT-FR-ACC-011 | Two editors open CUS-001. One changes telephone while the other changes credit from £250,000 to £275,000. Then have both edit credit. | Preserve independent edits. Show original, latest and proposed values. Enter and Cancel preserve the draft. Test Use latest and Use mine separately, save and refresh. A third intervening update must trigger another version check. |
| 11 · Lost reply · AT-WDES-020 | Interrupt acceptance, then commit acknowledgement, in separate runs. Issue concurrent duplicates and reuse a key with a changed input. Close and sign in again. | Resolve by original key, operation ID or authorized list. No fresh submission while uncertain. Confirm committed or proven non-commit before proceeding. Reject changed input and expired keys. Retain unresolved evidence. |
| 12 · Crash after commit · AT-WDES-021 | Stop delivery after provider commit, restart and redeliver the same event. Check a previously cached order and a dependent customer label. | Durable intents recover under stable IDs. The committed write stays committed. Bypass unprovably fresh data, reconcile invalidation and avoid duplicate business effects. |
| 13 · Interaction · AT-FR-ACC-004, AT-NFR-UI-001, AT-NFR-ACC-001 | Use W7, W13 and S8 with keyboard and screen reader. Exercise compact layouts, picker Escape, skip to rows, drawer focus, undo, preview, release readiness and closing the opener of a detached window. | Preserve row identity and visible controls, trap and restore focus, announce status accurately, and recover navigation in the remaining window. Capture speech separately from browser semantics. |
| 14 · Operational failure · AT-FR-ACC-018, AT-NFR-OBS-002 | Interrupt connectivity, fail a query, expire a session and withdraw a definition. Ask support to diagnose from the displayed reference. | Isolate the affected screen. Keep drafts only while permitted. Never queue offline writes. Support can determine actor, operation, provider, duration and outcome from redacted evidence. |

## 4. Review packet

Attach the approved catalogue, fixtures, threat model, versioned contracts, generated test-ID mapping, browser and provider results, access matrix, recovery traces, performance measurements, deployment manifest and rollback record. Keep unresolved findings visible with an owner and disposition. Link to the [original usability review](../../reviews/2026-12-19-usability/index.html) and [regression design](TEST-DESIGN-2026-12-13-browser-tests.md) for comparison.

**Acceptance demonstration.** Start clean, grant access, author, approve, publish, sign in, change data, interrupt a response, recover after restart, republish and roll back. Ask the reviewer to verify the active digest and the persisted row at each boundary. Configuration rollback must leave previously committed business data intact.
