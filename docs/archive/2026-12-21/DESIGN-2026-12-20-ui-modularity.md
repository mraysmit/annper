# Presentation-only components for Workspace and Studio

> **Archived 21 December 2026.** Current guidance is in [Component boundaries](../../TECHNICAL_DESIGN.md#component-boundaries).

**20 December 2026 · Proposed modular design for review**

[Source review](../../reviews/2026-12-20-modularity/ui-modularity.md) · [Delivery tasks](TASKS-2026-12-20-ui-modularity.md) · [Production plan](PLAN-2026-12-21-java-server-api-ui.md) · [First slice](PLAN-2026-12-19-first-production-slice.md)

## 1. Decision and scope

Give every UI component two inputs, an immutable display model and a way to emit a named user intent. A component can paint a screen, manage focus, announce a supplied message and report what the user did. It must be possible to render every state with the application, network, storage, clock and identity services absent. Repainting, mounting a second view or inspecting a preview must have no business effect.

Start with **Order register and Customer records** and their Studio editors. Prove the separation with a scoped lookup, an edit, a lost save reply and publication of a caption change. Apply the same boundary to the remaining families, live administration, reporting and diagnostics. Keep the current offline demonstration usable as a behavioral reference. Build production against explicit contracts. The existing service simulations remain examples of interaction states.

The [system design](../../controlled/annper-modern-web-system-design.md) §§6.3, 7–16, 18–23, 26 and 29 defines the constraints. The [functional specification](../../controlled/annper-functional-specification.md) defines observable behavior. Follow the [ADRs](../../controlled/annper-architecture-decisions.md) and [migration gates](../../controlled/annper-migration-master.md) for authority and delivery. This working proposal refines the plans. It leaves the controlled baseline, gate status, D-001 framework selection, D-015 review policy and deployment decisions unchanged.

## 2. Findings that drive the split

These are implementation risks in the reference mockups. The [review results](../../reviews/2026-12-20-modularity/ui-modularity.md#reproduced-behavior) distinguish eight isolated reproductions from the wider static inspection. The scenarios in the last column are acceptance tests to add. The [line inventory](../../reviews/2026-12-20-modularity/ui-modularity.md) assigns the rest of the source, fixtures and tools.

| Priority and source | Observable mechanism and risk | Required boundary and proof |
|---|---|---|
| First · [batch settlement](../../../prototype/annper-web-mockup.html#L900-L940) | Two deletes for one key both pass validation against the original list. The second removal uses index −1 and deletes an unrelated row. | M09. Reject repeated mutation targets before applying work. Reproduce the duplicate delete and prove the entire batch leaves all rows unchanged. |
| First · [Workspace stock submission](../../../prototype/annper-web-mockup.html#L2458-L2495), [stock commit](../../../prototype/annper-web-mockup.html#L1333-L1369) | The handler scans the visible table, passes `skipRules` and a commit callback. Settlement looks up drafts by screen ID. After a delay the selected instance or values can differ from those submitted. | M09–M11. Change service commits an immutable batch. Submit in A, open B on the same definition, complete A and verify only A's original values. |
| First · [status and action](../../../prototype/annper-web-mockup.html#L788-L816), [outcome](../../../prototype/annper-web-mockup.html#L2006-L2033) | A second unknown status read can call `settle`. Action registration can replace an existing key. Unknown saves retain callbacks and the default branch claims nothing was saved. | M10. Make status observational, deduplicate actions as well as changes and keep unrecognized or ambiguous results unresolved. Compare business rows and receipts before and after repeated checks. |
| First · [read coordination](../../../prototype/annper-web-mockup.html#L1761-L1795), [grid](../../../prototype/annper-web-mockup.html#L2168-L2174), [detail](../../../prototype/annper-web-mockup.html#L2417-L2427) | A loader gets a mutable screen and writes results before its caller checks the sequence. A late reply can change data even if its repaint is skipped. | M07. Stage a complete result and guard **before** any state or UI effect. Reverse completion order and inspect the next repaint as well. |
| First · [Workspace access](../../../prototype/annper-web-mockup.html#L1035-L1109), [Studio access](../../../prototype/annper-admin-mockup.html#L1148-L1274) | Separate in-browser evaluators, fixture rows and simulated actors mix display with authority. For example, field access has a permissive empty-role branch. Other guards may mask it. | M03, M05. One server policy for application access, a distinct live Studio policy and filtered responses. Deny at the service even with a forged intent. |
| First · [Studio checkpoint](../../../prototype/annper-admin-mockup.html#L811-L836), [version lines](../../../prototype/annper-admin-mockup.html#L311-L374) | A callback edits a global model alongside permission checks, history, audit and rendering. Temporary application swaps make the target implicit. | M13. Address every edit by application, draft, revision and entity. A stale edit or failed command changes neither history nor another application. |
| First · [release](../../../prototype/annper-admin-mockup.html#L1058-L1130), [browser timer](../../../prototype/annper-admin-mockup.html#L2375-L2388) | Scheduled activation is driven by an open page and consults its read-only state. | M14. A durable worker rechecks the exact candidate and eligibility with all browsers closed. Two workers racing produce one activation record. |
| Next · [form collection and equality](../../../prototype/annper-web-mockup.html#L1933-L1942) | Numeric conversion and string comparison can lose precision or equate false with missing. | M09. Typed draft codecs distinguish absent, null, false, zero and empty text. Round-trip a high precision amount. |
| Next · [commands](../../../prototype/annper-web-mockup.html#L1370-L1461), [delegated events](../../../prototype/annper-web-mockup.html#L3621-L3684), [Studio events](../../../prototype/annper-admin-mockup.html#L2210-L2240) | Elements enter command context and handlers mutate shared state. Different input paths can bypass the same checks. | M04, M06. Click, shortcut and menu produce the same data and decision. No event or element survives dispatch. |
| Next · [preferences](../../../prototype/annper-web-mockup.html#L1110-L1151), [output](../../../prototype/annper-web-mockup.html#L2874-L2975) | An earlier failed preference save can restore an obsolete value. A file built from available rows cannot establish complete or authorized export. | M06, M12. Serialize preference writes per key. Verify all authorized result pages, revocation and expiry at download. |
| Before moving code · [contract runner](../../../tests/fixtures/reference.cjs#L27-L90) | The remaining reference fixtures reconstruct selected functions from inline source by indentation. A correct file move can disable the evidence for it. | M01–M02. Capture the baseline, then run the same cases against public boundaries alongside the original tests. |

## 3. Module boundaries

The names below describe logical packages and their public responsibilities. They can live in one build. Each arrow shows an allowed source dependency. Runtime events return through a typed output supplied at composition.

```text
workspace/views ─┐
studio/views ────┼──> ui/controls ──> ui/contracts
                 └──────────────────> ui/contracts
workspace/presenter, studio/presenter ──> ui/contracts + application snapshots
workspace/controller, studio/controller ──> application state + ports + value types
browser adapters, HTTP adapters ──> ports + wire contracts
production entry ──> controllers + presenters + views + production adapters
demo entry ──> controllers + presenters + views + fixture adapters

API handlers ──> server use cases ──> domain rules + store/provider ports
workers ──────> server use cases
platform store and business provider adapters ──> their respective ports
```

| Package | Owns | Boundary |
|---|---|---|
| `ui/contracts`, `ui/controls` | Closed display types, event variants, theme tokens, fields, menus, dialogs, status, focus and keyboard primitives | No product state. Controls accept labels, options, values and errors. No application imports, global registry or arbitrary markup. |
| `workspace/views`, `studio/views` | Shells, pages, screen families, editors, accessible alternatives and local interaction | Compose controls from prepared data. Children emit a typed choice. Only the host binds the intent sink. |
| Feature presenters | Pure projection of a read-only application snapshot and explicit locale, presentation preferences and display context | Map known states to labels, formatted values, visibility, disabled reasons, live text and semantic focus targets. No loading, policy evaluation or writes. |
| Feature controllers and state | Session transitions, per-instance queries and drafts, selection, dirty guards, workflow state, command routing, operation reconciliation | Consume plain input. Produce a new snapshot and request effects through owned ports. No DOM, renderer references, callbacks stored as state or transport details. |
| Value types and client rules | Canonical typed IDs, exact decimal and time representations, field parsing, equality and early feedback from supported constraints | Pure and independently testable. Authoritative validation, calculations, authorization and commit stay on the server. |
| Client ports and adapters | Session, definitions, query, lookup, change, action, status, preferences, messages, output, authoring, grants, clock, history, window and file capabilities | Ports describe application operations. Adapters translate protocols, handle cancellation and dispose resources. Presenters and controls cannot obtain a port. |
| Server use cases | Session and policy, compiler and release, query, change, action, operation recovery, reporting, live grants, jobs, audit and effects | Authenticate, authorize, validate and scope each call. Return permitted typed data and stable error codes. Only qualified adapters touch drivers or stores. |
| Entry points | Construct compatible dependencies, bind subscriptions, deliver snapshots and dispose the tree | Production has no path to demo globals, local fixture rows, actor switches, fault injection or guide scripts. Tests can replace adapters at assembly time. |

Keep feature-specific rules next to the feature. Share controls, data contracts and pure value types where semantics actually coincide. Studio preview consumes the same screen presentation package with a bounded preview model and a restricted sink. It cannot import Workspace controllers or execute a real mutation. Neither application reaches through the other application's internal files.

### Component contract

The following shapes illustrate the boundary. Exact language and wire formats remain open.

```text
mount(host, display, emit) -> { update(nextDisplay), dispose() }

Display       = { instance, revision, title, phase, fields, commands, body,
                  feedback, focusRequest? }
FieldDisplay  = { id, label, control, inputText?, checked?, selectedKey?,
                  options?, readOnly, required, help?, problems }
Command       = { key, label, enabled, disabledReason?, busy }
Body          = Grid | Record | Detail | Tree | Junction | Chart | Action | StudioPage
Intent        = InputChanged(instance, field, rawValue, rowToken?)
              | ItemChosen(instance, field, optionKey)
              | CommandInvoked(instance, commandKey, targetKey?)
              | DialogAnswered(instance, promptId, choice)
              | WindowRequested(instance, firstIndex, count)
              | PropertyEdited(instance, entityId, propertyId, rawValue)
```

Use a discriminated union for each body and intent. Give screen, row, option, command and draft identifiers distinct types. Pass inert text, typed values and allowed control kinds. Keep credentials, raw provider rows, executable templates, callbacks and hidden field values out of display models. Encode untrusted text on output and validate allowed links. Event payloads carry stable keys and raw input. The host associates the originating view revision with dispatch and rejects stale bindings. No control receives a service locator, store, unfiltered definition or arbitrary execution function.

- **Local to a component** are focus, caret and input composition, hover, open menu, purely visual expansion, scroll position, splitter drag feedback, observed size and virtual row window. Commit input deltas as they change. A rerender must preserve a pending edit and avoid resetting the caret.
- **Outside a component** are the selected business key, query, sort, page, draft, validation, dirty flag, dialog decision, undo history, preference, session, role, operation key, retry, clock and navigation. A virtual grid may report its visible interval. The query controller decides whether to request more data.
- **During disposal** detach local handlers and observers, release pointer capture and restore focus if the target still exists. The host unsubscribes and disposes its scope. Repeated disposal is safe. A later update cannot revive a disposed view.

## 4. State and execution

| Lifetime | Single owner and key | On change or exit |
|---|---|---|
| Signed-in session | Session controller tracks a local generation. The server owns the session and identity. | On logout, expiry or revocation advance the generation, stop subscriptions, clear private display, drafts and caches, and close related windows as applicable. Recover pending outcomes through a fresh authorized query. |
| Shell and preferences | Shell owns application, route, open tab IDs and pending navigation. Preference controller keys changes by subject, application, screen and setting. | Only route-safe values go into history. Serialize writes per key, track last acknowledged value and retain newer edits on failure. Recheck compatibility on version change. |
| Screen | Screen controller owns a unique instance, pinned definition version, criteria, sort, page, business selection, original and draft. | Two tabs with the same definition remain independent. Ask Save, Discard or Cancel before a destructive transition. Withdrawal blocks new execution and follows the controlled recovery rules. |
| Read | Coordinator owns instance, session generation, pinned version, purpose, request sequence and relevant parent or field key. | Supersede only the same purpose. Abort if possible and discard late success, error and cleanup effects. Never write into a live state object from an adapter. |
| Write or job | Client tracks an immutable submission and receipt. The service owns scoped idempotency, canonical input digest, durable status and effects. | Closing a tab stops local observation. It cannot prove cancellation or rollback. Reopen via authorized recent operations and status. |
| Studio | Draft controller owns application, version line, draft ID, expected revision, selection and history. Release service owns validation, candidate digest, approvals and schedule. | Reject stale revisions. Keep history scoped to the draft. Re-evaluate permissions on undo, redo and release. Live Studio grants have a separate command and audit path. |

### Read, edit and reconcile

1. The shell opens a permitted screen by stable key. Resolve the filtered definition and capability hints. The query service applies protected scope before user criteria, ordering, paging, counts and projection. A cached or conditional reply must pass the same authorization checks. Never treat an empty result as a transport failure.
2. The adapter returns a value. The coordinator compares the entire request identity with the current owner **before** replacing rows, errors, busy state, selection or focus. Update dependent data together. Coalesce auto-refresh, pause for dirty or uncertain work and retain the prior usable projection where permitted. Connectivity loss blocks new work. There is no offline write queue.
3. On `InputChanged`, the draft controller keeps raw text, parsed value or problem, and original separately. An option selection carries its key independently of its caption. The presenter projects field messages and the first invalid target. Cancel restores the original. A pending navigation waits for a confirmed save or explicit discard.
4. A save command freezes one submission containing the application, definition version, target, typed keys, expected row versions, tokens and changed values. Bind one idempotency key to that intent. For stock, include the master key and every changed detail key and version. The service checks the principal, scope, relationships, types, unique row tokens, duplicate targets, concurrency and affected counts before committing the batch atomically. Reject a different payload under the same identity. No settlement step reads the active tab or the DOM.
5. Resolve the receipt according to the table. A newly authorized load can reconcile rows after a commit. Preserve the committed outcome if invalidation, message delivery or repaint fails. Required effects use stable event identities and durable recovery. Status requests cannot execute a mutation, advance a simulated commit or resubmit an action.

| Result | Application transition | Display |
|---|---|---|
| Committed | Reconcile tokens, keys, versions and authorized values with the submitted revision. Clear only the corresponding edit. | Success, refreshed data and any pending effect status |
| Rejected | Keep draft and map problems to field and row tokens. A corrected submission is a new intent. | Inline problems, summary and focus request |
| Conflict | Keep base, proposed and permitted current values separate. Require an explicit resolution against a fresh version. | Review differences, reload or revise |
| In progress, unknown, missing reply after dispatch or unrecognized response | Block repeat submit. Query the same authorized operation or recover by its original identity. Escalate unresolved status with a safe reference. | Pending or outcome unknown, Check status, no claim of rollback |
| Confirmed failure before commit or confirmed cancellation | Release the lock only on definitive evidence. Keep a recoverable draft where permitted. | Explain what happened and offer the permitted next action |
| Access lost or definition withdrawn | Stop new execution, remove prohibited data and preserve server recovery. Recheck authorization for status and files. | Safe refusal or withdrawal and available recovery steps |

### Author, preview and publish

1. A property edit supplies an entity, property and raw value. The controller attaches explicit application, draft ID and expected revision. The authoring service validates capability and target, applies a named operation and records the new revision, contributor, invalidations and audit consistently. Return an updated snapshot or precise refusal. Undo and redo are authorized changes.
2. Run shape, reference, expression, type, provider, cache, scope and compatibility checks without executing authored text. Return diagnostics by entity path, field, severity and code. Discard a result for a superseded revision. Compare immutable snapshots for impact. File import stages an isolated candidate for validation before apply.
3. Render preview with bounded nonproduction data and the shared presenter and controls. Permit local inspection only. Keep live grants, publication, production queries, writes, actions, downloads and scheduling unreachable from preview.
4. Bind reviews to the exact digest and eligible independent reviewers under D-015. Edits invalidate prior approval. Retain eligible reviews across an identical successful check. Activate atomically with the active version and audit. A durable scheduler rechecks the candidate, current grants, blockers and competing activation even when no user is signed in. Record refusal for stale or ineligible work.
5. Publish application roles and users only with their own application. Studio administration uses fixed platform roles, independent approval by an administrator other than proposer and recipient, no self-change, immediate revocation and at least two administrators. Recheck on the server. Rollback, withdrawal and retirement use audited lifecycle commands. Workspace handles open drafts independently of the Studio page.

## 5. Component allocation

All views below follow the same mount, update and disposal rules. Presentation includes keyboard and assistive behavior. Each row names the separate owner to call through an intent.

| Workspace surface | Component presents | Application or service owns |
|---|---|---|
| Shell, tabs, shortcuts, command bars, dialogs | Permitted items, active indicators, hints, prompts, status and focus | Shell routes, dirty guard, command availability, session, preferences, detach and recovery |
| Order register and Risk register | Grid headers, visible cells, row keys, selected state, removable criteria, group and count labels | Scoped query, sort, filters, grouping, pagination, selection, lookup and versioned edits |
| Customer records | Grouped fields, lookup display, problems, navigation and dirty indicators | Record cursor, validation, typed changes, conflict and delete |
| Inventory by product | Master choices, stock inputs and per-line feedback | Parent selection guard, scoped detail load and atomic batch |
| Regional hierarchy | Tree keyboard movement, expansion visuals and detail panel | Stable node selection, expansion restoration and cancellation of obsolete detail |
| Customer products | Available and assigned lists, named transfer buttons | Eligibility, independent add/remove rights, set difference and atomic persistence |
| Sales performance | Year and period controls, chart and equivalent table | Typed parameters, scoped aggregate and consistent output series |
| Repricing action and Run limit check | Input, confirmation, progress, cancellation availability and result | Action validation, execution, deduplication, cancellation boundary and outcome |
| Jobs, downloads, print, messages and support | Job list, progress, expiry text, announcements, print layout and safe references | Authorized report requery, worker, storage, downloads, message lifecycle, browser effects and redaction |

| Studio destinations | Component presents | Application or service owns |
|---|---|---|
| All applications, Overview, Application, Navigation | Catalogue cards, readiness, properties and ordered items | Version line, selection, edits, ordering constraints and navigation |
| Screen designer, DataClasses, Connections, Value lists | List, Preview, Edit, field descriptors and diagnostic links | Binding, type system, references, safe connection checks, draft history and isolated preview |
| Application roles, Application users | Grant matrix, override controls and scoped simulation results | Draft-only changes, effective policy calculation and activation on publish |
| Validation, Impact analysis, Versions & publish, Audit history | Problems, changed entities, allowed actions, reason prompts and history | Compiler, comparison, maker/checker, publication, lifecycle and durable audit |
| Studio users, Studio roles | Current grants, pending requests, decisions and refusal reasons | Live administration and two-person safeguards independent of application drafts |
| Reports & export, System | Definition editors, permitted settings and messages | Report validation, environment restrictions, message service and operational policy |

## 6. Enforcing the boundary

- Enforce package direction over direct, transitive, re-exported and dynamic dependencies. Reject ambient application or fixture globals in presentation code. Check production output for demo modules and scenario paths. Permit DOM access only in view code, browser adapters and mounting code. Forbid network, storage, navigation, service access, business timers and global state mutations in views. Forbid DOM access in presenters, controllers, domain rules and service contracts.
- Exercise each component with frozen models and an intent collector in a browser. Repaint twice, use keyboard and pointer, then dispose and remount. Verify accessible output, exactly one intent per action, no input mutation, unsolicited effects or retained handlers. Test pure presenters and workflows headlessly. Include a failing sample for each forbidden dependency category.
- Keep the current local HTML entry points and sample files usable during any reference extraction. If split, use local script loading compatible with the existing launcher and isolate assembly in a demo entry point. Keep a single owner of each state transition during migration. Remove an old path after parity. Roll back a failed change by reverting that feature's wiring and matching package together. Never route production to a fixture or replay an outstanding write.
- Apply the [task acceptance checks](TASKS-2026-12-20-ui-modularity.md) per feature. A green browser journey alone cannot demonstrate policy, durability or transaction boundaries. Prove those through the real API, provider and worker before claiming production equivalence.
