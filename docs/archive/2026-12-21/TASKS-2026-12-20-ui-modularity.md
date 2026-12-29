# UI modularity tasks · Workspace and Studio

> **Archived 21 December 2026.** Current guidance is in [UI acceptance register](../../IMPLEMENTATION_PLAN.md#ui-acceptance-register).

**20 December 2026 · Proposed engineering backlog**

[Design and findings](DESIGN-2026-12-20-ui-modularity.md) · [Line-by-line scope](../../reviews/2026-12-20-modularity/ui-modularity.md) · [Production sequence](PLAN-2026-12-21-java-server-api-ui.md) · [Gate D backlog](PLAN-2026-12-19-first-production-slice.md) · [Browser evidence](TEST-DESIGN-2026-12-13-browser-tests.md)

**Goal.** A component can display every supported state and report input with only frozen display data and an event collector. The same workflow can finish without a browser. All state changes, policy decisions and external effects have named owners and independent tests.

## How to deliver

The [M01 baseline](../../reviews/2026-12-20-modularity/baseline.md) and [M02 test bridge](../../reviews/2026-12-20-modularity/test-bridge.md) are in place. The [M03 experiment](../../../spikes/modularity/README.md) now runs. All twelve M04–M15 packages have [local code and evidence](../../reviews/2026-12-20-modularity/spike.md). Production acceptance remains open. Checked boxes below record observed work at the stated boundary. M numbers are local work IDs. D1–D9 and E1–E9 refer to the existing delivery plans. Keep the [migration master](../../controlled/annper-migration-master.md) gates and [readiness review](../../controlled/annper-modern-web-system-design.md#35-definition-of-implementation-ready) in force.

| Order | Deliverable | Completion point |
|---|---|---|
| 1 · Reference and contracts | M01, M02, then M03. Agree intents, ownership and failure cases. Demonstrate the boundary in the D-001 spike. | Baseline and test bridge before any file moves. Keep framework and host selection open through the applicable decisions. |
| 2 · Shared foundation | M04 and M05. Draft contracts early. Establish production packages and checks with D1 after Gate C. Use D2 and D3 for authoritative identity, store and compiler dependencies. | A field and dialog render in isolation. A refused request discloses no protected value. |
| 3 · First publication | M06 shell contract, M13 and M14 for D4. Limit the first candidate to the two planned screens and their dependencies. | Studio authors, previews and activates the reviewed candidate. |
| 4 · Workspace slice | M06–M08 for D5, M09 for D6, M10 for D7. Finish the applicable M04, M06 and M12 cases for D8. Run M15 at D9. | Order and customer journeys, session isolation and real recovery pass together. |
| 5 · Remaining scope | Extend M05–M10 and M13–M14 as required by E1–E4. Complete M11 and M12 for E5–E7. Repeat M15 for each admitted adapter and store under E8–E9. | All admitted families and Studio pages have evidence. Unapproved commands stay absent from candidate definitions. |

For each move, identify the source range, its replacement module, a public behavior test and the obsolete path to remove. Characterize first, move one responsibility, switch one entry point, run parity and delete the superseded wiring. Preserve the reference demo. A production-only module need not be backported into the reference HTML. Record intentional differences, especially where a stand-in simulates authority or time.

## Foundation

### M01 · Record the baseline and open decisions

**Lead** Test and product · **Depends on** source review · **Evidence** WDES-002, 013, 018

- [x] Match the [inventory](../../reviews/2026-12-20-modularity/ui-modularity.md) to the working tree. Recheck changed ranges and record the commit or working snapshot used for comparison. Capture runner versions, configuration digests, browser matrix, failing cases and screenshots.
- [x] Map W1–W13, S1–S8, configuration variants, combined journey and demo to the slice or an E increment. Confirm sample differences in the [slice catalogue](PLAN-2026-12-19-first-production-slice.md) including scope, precision, cache, output and review policy.
- [x] Turn the [eight reproduced cases](../../reviews/2026-12-20-modularity/ui-modularity.md#reproduced-behavior) into repeatable regression tests. Mark each expected failure against the current implementation and require the corrected behavior in the replacement.
- [x] **Pass when** each surface and high-priority finding has a named owner, baseline example and expected outcome. Distinguish reproduced behavior from static risks and unresolved product decisions.

[M01 evidence and comparison matrix](../../reviews/2026-12-20-modularity/baseline.md) · [Eight executable cases](../../../tests/contracts/modularity.cjs). The reference run reports eight expected failures separately from the 112 passing contracts. Chrome passed all journeys. Edge stopped during date and time entry in S2 and S7. The M02 keyboard change addresses both cases.

### M02 · Make tests independent of inline source layout

**Lead** Test and client engineering · **Depends on** M01

- [x] Catalogue the indentation extractor, inline script anchors, VM contexts and synthetic globals in [Test-Mockups](../../../tests/contracts/Test-Mockups.cjs). Provide a public test entry for each extracted responsibility. Keep legacy assertions running during migration. Reuse the same data and compare observable outcomes.
- [x] Change the configuration-copy harness to include any newly required local scripts. Preserve missing and altered configuration cases. Keep browser locators tied to visible controls and accessible names.
- [x] **Pass when** a moved or reformatted pilot function still passes its behavior cases, an intentional behavior fault fails, and no migrated case relies on function source text. Retire each extraction helper only after its final consumer has moved.

[M02 evidence and fixture catalogue](../../reviews/2026-12-20-modularity/test-bridge.md) · [Validator](../../../prototype/workspace-validation.js) · [Standalone behavior checks](../../../tests/contracts/Test-Validation.cjs). The remaining inline extractions live in [reference fixtures](../../../tests/fixtures/reference.cjs).

### M03 · Establish composition and enforce dependencies

**Lead** Client architecture and build · **Depends on** M02 · **Evidence** WDES-016, 018

- [x] Define the [allowed dependencies](DESIGN-2026-12-20-ui-modularity.md#3-module-boundaries), closed display and intent types, read-only snapshots and owned ports. Bind presenters, views, controllers and adapters in the entry point. Keep the three configuration globals and demonstration controls confined to local assembly.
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

## Workspace

### M06 · Own shell, commands, navigation and preferences

**Lead** Client application · **Depends on** M03–M05 · **Evidence** W1, W2, W7, W10, W13, WDES-006, 008, 017

- [ ] Bind every menu, toolbar and shortcut to the same stable command key. Replace element context and active-screen fallback with explicit instance and target IDs. Define Save, Discard and Cancel transitions and prompt identity. Bind browser history, detach, preference storage and session effects through ports.
- [ ] Scope settings by subject and application. Serialize saves per setting and keep the newest intended value. Revoke subscriptions and purge private state on sign-out. Recheck the draft guard when a navigation resumes.
- [ ] **Pass when** duplicate tabs and detached windows stay independent, Cancel preserves edits, a failed earlier resize save cannot undo a later one, and late callbacks after logout cannot repaint protected data.

### M07 · Coordinate all reads before applying results

**Lead** Client application and query · **Depends on** M06 · **Evidence** W7, W8, W12, WDES-017, 022, 023

- [ ] Replace in-place family loaders with returned values. Apply the [request identity rules](DESIGN-2026-12-20-ui-modularity.md#4-state-and-execution) to definition, page, lookup, detail, validation and refresh. Check success, error and cleanup. Centralize the refresh scheduler and cancellation.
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

- [ ] Replace retained callbacks with serializable operation state. Implement every transition in the [outcome table](DESIGN-2026-12-20-ui-modularity.md#4-state-and-execution). Share the identity and duplicate-payload rules across change, action and other mutations. Keep status read-only.
- [x] Strengthen [RT-12](../../../tests/contracts/Test-Mockups.cjs#L1691-L1699) in the [replacement protocol suite](../../../spikes/modularity/test/protocol.test.mjs). Hold settlement separately, poll repeatedly and assert zero business changes. Release settlement independently, restart and recover the same operation. Confirm exactly one commit and one logical effect.
- [ ] **Pass when** a lost response, malformed receipt, cancellation race, key reuse with different input, effect failure and reopen in another session all give accurate outcomes. No blind replay, false failure or stale callback can clear a newer draft.

### M11 · Complete the other families and atomic detail changes

**Lead** Workspace, action service and providers · **Depends on** M07–M10 · **Evidence** W4–W7, W12, E5–E6, WDES-002, 005, 009, 020

- [ ] Build Inventory by product from keyed detail drafts. Eliminate DOM scans, rule bypasses and commit callbacks. Delay A's response while B opens the same screen on a different master. Prove the exact submitted values commit to A alone. Fail one version check and verify the entire batch rolls back.
- [ ] Test stale hierarchy detail, expansion restoration and atomic junction edits with distinct add and remove permissions. Reuse the grid for Risk. Compare Sales performance chart and table from the same projection.
- [ ] Bind Repricing and any admitted Run limit check to typed action contracts. Exercise validation, confirmation, progress, duplicate submit, cancellation before and after the commit boundary and recovered results.
- [ ] **Pass when** all seven families use the same component boundary, no renderer reads source rows or executes a business rule, and every admitted command has a fixture case and a service-backed test.

### M12 · Move output, messages and support effects to adapters

**Lead** Reporting, operations and browser integration · **Depends on** M05–M07, M10 for durable operations · **Evidence** W5, W8, W11, E4, E7, WDES-009, 012, 022

- [ ] Separate file selection and browser print or download from job creation, format conversion and protected retrieval. Requery authorized results at the requested scope. Use server-owned job status, expiry and withdrawal checks. Release windows, file handles, object URLs and subscriptions.
- [ ] Move message delivery, deduplication, read state, time and diagnostics to their owners. Present redacted support references. Limit D delivery to enabled commands and applicable messages.
- [ ] **Pass when** exported row counts and types match the authorized query across pages, print is readable, expired or revoked files are refused, delayed messages appear once and a failed diagnostic sink leaves the transaction outcome intact.

## Studio

### M13 · Make authoring explicit and preview isolated

**Lead** Studio and metadata · **Depends on** M04–M05 and the shell contract from M06 · **Evidence** S1–S8, WDES-019, 027–028

- [ ] Replace global application swaps and callback checkpoints with named draft operations. Include application, draft, expected revision and entity identity. Scope selection, history and undo/redo. Return diagnostics and allowed commands in projections. Keep live administration in a separate controller.
- [ ] Bind all [Studio destinations](DESIGN-2026-12-20-ui-modularity.md#5-component-allocation) to projected fields and explicit intents. Begin with the two slice screens. Use the shared control contract with bounded preview data and a restricted event sink. Keep connection checks behind a privileged service.
- [ ] **Pass when** edits, undo, redo and denied changes leave the other application untouched. Two editors cannot silently replace the same revision. No preview can call a live write, release, grant, action or report service. Preserve selection and focus across pane changes.

### M14 · Isolate compilation, approval and release

**Lead** Metadata, release and operations · **Depends on** M05, D3 for compiler, M13 for UI integration · **Evidence** S1–S8, WDES-001, 007, 019, 022, 024

- [ ] Run structural and semantic checks, canonicalization, dependency analysis and impact comparison on immutable inputs. Return paths and reasons. Stage import and reject invalid or cross-application references without changing the draft. Prove a late validation result cannot enable Publish.
- [ ] Implement digest-bound independent reviews under the approved policy, contributor checks, atomic activation, audit, rollback and withdrawal. Retain valid reviews after identical successful checks. Invalidate on edit. Distinguish publication from live platform grant approval.
- [x] For E3, move scheduled work to a durable worker. Close all browsers, advance an injected clock and race two workers. Repeat with an edited candidate and a revoked reviewer or scheduler. Record the result and recheck on restart.
- [ ] **Pass when** identical inputs compile identically, unsafe candidates never execute, only an eligible candidate activates once, and Workspace observes the new version through its normal authorized load. Withdrawal stops new execution and preserves permitted status recovery.

## Acceptance and rollout

### M15 · Verify each increment and remove superseded paths

**Lead** Test, accessibility, operations and product · **Depends on** all tasks applicable to the increment · **Evidence** D9, E9, WDES-010, 011, 013, 018, 025

- [ ] Run dependency checks and headless application suites, isolated browser components, protocol tests and full journeys. Use real implementations, controlled protocol fixtures or lightweight purpose-built fakes. No mocking frameworks. Exercise actual serialization, transport, response parsing, failure and cleanup. Run live integration for provider and identity compatibility.
- [ ] Keep [coexistence](../../../tests/browser/journeys/90-together.cjs) and [guided demo](../../../tests/browser/journeys/96-live-demo.cjs) evidence separate from the production test. Publish in Studio, read in a different authorized Workspace session, edit an order, interrupt a customer save, restart, recover once and verify audit, durable effects, the reader's restrictions and Risk isolation.
- [ ] Check Workspace compact mode at height ≤650 or width ≤760 CSS pixels and either side of both boundaries. Verify the first row, sticky identifier, More, clear criteria, count announcement and focus at 911×512, 960×540 and 683×384. Check Studio List, Preview and Edit at ≤1100 and modal navigation at ≤760 including 390, 683 and 960 widths. Include keyboard, zoom, manual speech and both themes.
- [ ] Remove migrated source extraction, direct globals, redundant listeners and superseded paths. Rehearse reverting the feature's wiring and compatible modules without losing an operation or substituting demo data. Recheck the source inventory and link test results, screenshots, traces, incident references and open decisions to the relevant task.
- [ ] **Pass when** every shipped component works with inert inputs alone, every workflow runs headlessly, dependency checks have no forbidden edges, all applicable acceptance cases pass and remaining decisions or exclusions are recorded against the governing gate.

### Repeatable checks

Run from the repository root. The browser command requires `ANNPER_BROWSER` configured for the test browser. These commands cover the existing repository. Add the new boundary, service and provider suites to the Maven build as their modules land.

```powershell
pwsh -NoProfile -File scripts/documentation/Test-Documentation.ps1
node tests/contracts/Test-Mockups.cjs
node tests/contracts/Test-Validation.cjs
node tests/browser/run.cjs --coverage
Set-Location spikes/modularity
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd test
npm.cmd run browser
```

On 20 December the contract suite passed all 112 checks against the reference files. The [existing browser record](TEST-DESIGN-2026-12-13-browser-tests.md) covers the mockups. Neither result verifies the proposed production modules. Record pass, failure or skipped status separately for each environment, along with any unavailable legacy source check.
