# M02 · Testing across file moves

**20 December 2026** · [Backlog](../../IMPLEMENTATION_PLAN.md#ui-acceptance-register) · [Original review](ui-modularity.md) · [M01 baseline](baseline.md)

Workspace and the Node contracts now call the same [field validator](../../../prototype/workspace-validation.js). It accepts field definitions and a values object and returns problems in field order. The page loads a classic script for local `file://` use. The Node entry exports `validate` directly. This move preserves the sample’s conversion and date rules. Exact decimals and calendar semantics remain in M09.

## Pilot and checks

The pilot replaces the reviewed Workspace lines 1930–1949. The page binds the validator once, before constructing the sample service. The inline declaration and all extraction of `validate` have been removed. The retained form collector, inventory submission and service use the same validator in their fixtures as in the page.

Before switching the page, 18 inputs across 13 field sets compared the complete problem arrays from the original and moved functions. The first run caught a wording difference for `ABOVE_MAXIMUM`. Restoring “must not exceed” made all 234 comparisons pass. The [standalone contract](../../../tests/contracts/Test-Validation.cjs) now pins that message, the six original RT-06 examples, boundary values, non-finite input and date syntax. UI-06 retains its checks on form collection and zero.

```powershell
node tests/contracts/Test-Validation.cjs
node tests/contracts/Test-Mockups.cjs
node tests/contracts/Test-Mockups.cjs --require-corrected
pwsh -NoProfile -File scripts/documentation/Test-Documentation.ps1
node tests/browser/run.cjs --coverage
```

The first command copies the implementation to a new directory and filename, imports it without HTML or configuration and runs the contract. It then verifies that dropping the maximum error fails the corresponding assertion. It cleans up the temporary directory even on failure. The full suite calls the same contract against the actual module. The strict command deliberately exits 1 for the eight M01 defects. Set `ANNPER_BROWSER` for the final command.

## Test entry points and remaining dependencies

Import [reference.cjs](../../../tests/fixtures/reference.cjs) for the inline reference. Each factory creates an isolated context. Use the named methods in new tests. Existing string expressions use the compatibility method `run` until their assertions migrate. The [eight probes](../../../tests/contracts/modularity.cjs) now use plain calls and retain the M01 observation and corrected-outcome pairs.

| Entry | Responsibility and consumers | Fixture inputs and remaining extraction |
|---|---|---|
| `require('../../prototype/workspace-validation.js').validate` from tests/contracts | Workspace field rules, UI-06, RT-06, batch checks and inventory | Plain data only. No HTML, DOM, ambient configuration, VM or source parsing. |
| `studio()`, `validCandidate(s)` | Configuration, authoring, review, release, policy, grants, preview, audit and renderers. Studio contracts and M14 | Named Studio functions, state, model, release count and collected dialogs and messages. Fresh initial data, fixtures, selection, host, control lookup, escaping and application selectors. Rendering, chrome, modal, status and toast effects use six local substitutes. |
| `form()` | Collection and equality, UI-06 and M09 | Real collectForm, isEmpty and sameValue with supplied controls. Numeric coercion is still observable. |
| `inventory(change)` | Stock validation and settlement, Pass 2 and M11 | One initial tab, cloned stock, empty DOM scan, injected change transport, rendering and status sinks. Exposes saveDetail, saveStock and per-tab state. |
| `access()` | Application, command and screen permissions, RT-04 | Sample grants, online workspace, detached map and support flag. Exposes checks including may and commandState. |
| `navigation()` | Parsing, route hashes and instance identity, RT-05 | Two order tabs, an active key, empty screens and URLSearchParams. |
| `workbook()` | Spreadsheet serialization, RT-07 | Real safeCellText, xmlText and workbookXml. The separate print registration assertion still checks source. |
| `messages()` | Delivery, deduplication and invalidation, RT-08 | Clean and dirty instances, read state, telemetry, IDs and collected refresh, dialog and session effects. |
| `service(wait)` | Query, command, action, status and session checks, RT-09–15 and M09–M10 | Real api, sim, permission and scope functions, cloned database and session epoch. Immediate wait by default. A held promise controls late completion. |
| `grid(query)` | Read coordination, M07 | Real loadScreen and grid loader, ready tab, injected query, inert focus, rendering, route and selection effects. |
| `preferences(prefs, savePreference)` | Preference ordering, M06 | Supplied store, transport and render callback with an inert toast sink. |

The [compatibility layer](../../../tests/fixtures/reference.cjs) owns the remaining layout assumptions.

- `implementation` finds named functions by a four-space declaration and matching closing brace, including one-line and async bodies. Shared Workspace setup rebuilds source, session, metadata and database in each VM. Each factory requests only its own declarations.
- Studio enumerates top-level declarations, takes the `esc` line and uses the block from `configKeys` up to `titles`. One compiled script runs in fresh contexts. The service takes the block from `api` up to `iconMap`. The grid uses the `gridType` literal through its closing brace.
- [Test-Mockups](../../../tests/contracts/Test-Mockups.cjs) retains script ordering and parse checks, configuration assignment and digest checks, bootstrap and markup assertions, command registration and printer wiring checks. These checks cover the reference layout. The pilot contract depends solely on returned problems.
- Retire each block or helper when the final consumer switches to a module. Reuse the same inputs against each replacement. To revert the pilot, restore the inline validator with its original test setup and revert its script tag, binding, tests and coverage entry together.

## Browser evidence

On 20 December, all 112 contracts passed, the reference reproduced exactly eight expected failures and strict mode rejected all eight. Relocation and deliberate fault detection passed. Documentation validation reported zero errors. Legacy source verification remained unavailable.

| Browser | Journey passes | Steps | Time with four workers |
|---|---:|---:|---:|
| Chrome 159.0.8154.112 | 60/60 | 486/486 | 201.3 s |
| Edge 159.0.4402.72, fresh run | 60/60 | 486/486 | 198.5 s |

The first Edge run alongside Chrome stalled in W7 while reattaching a window with unsaved edits. The test browser was stopped after the other journeys completed. Both W7 passes succeeded in a fresh full run. The cause of the stall remains unconfirmed.

The [copy harness](../../../tests/browser/run.cjs) already copies the complete prototype tree. It now checks the local page and script files before changing configuration, removes partial copies on setup errors and includes the validator in Workspace coverage. All 17 configuration variants remain. The [W3 caption variant](../../../tests/browser/journeys/25-workspace-orders-changes.cjs) also clears Account owner, saves and checks the renamed field’s required message and invalid state through visible labels.

In a separate native date-time control, entering 07092026, Tab and 1001 gave an empty value in Edge and the expected value in Chrome. ArrowRight after the year produced 10:01 and 08:00 correctly in both. [enterSchedule](../../../tests/browser/support/studio.cjs) now uses that keyboard sequence and checks the exact value before Schedule in all three paths. The isolated Edge reruns passed S2’s 11 steps and S7’s 10 steps. This fixes test input only. The M14 history-view defect still reproduces.

## Source changes since M01

The combined inventory matched 46 files and 16,942 lines. No configuration digest changed.

Use the [original normalization](ui-modularity.md#snapshot-inventory) and the following replacements and additions. The historical review ranges refer to their recorded snapshot. In the current Workspace page, the original service through form collector moved down eight lines and the code following validation moved up twelve lines. Use the named entries above for the reorganized test runner.

| File | Lines | SHA-256 prefix |
|---|---:|---|
| [Workspace](../../../prototype/annper-web-mockup.html) | 3908 | `f1836270fd8ab8fc` |
| [Validator](../../../prototype/workspace-validation.js) | 34 | `2ebbe5c30cb7242d` |
| [Contracts](../../../tests/contracts/Test-Mockups.cjs) | 1758 | `008f20fe11ada739` |
| [Validation cases](../../../tests/contracts/Test-Validation.cjs) | 47 | `45d7a5b495976eac` |
| [Reference fixtures](../../../tests/fixtures/reference.cjs) | 192 | `5795e15ddc00ced6` |
| [Known failures](../../../tests/contracts/modularity.cjs) | 187 | `faea6aab9a1bd566` |
| [Journey runner](../../../tests/browser/run.cjs) | 199 | `46e3206b58b33a34` |
| [Studio input](../../../tests/browser/support/studio.cjs) | 80 | `66bc044eb8a8fda5` |
| [W3 changes](../../../tests/browser/journeys/25-workspace-orders-changes.cjs) | 213 | `8a181451a4b514f2` |
| [S2](../../../tests/browser/journeys/80-studio.cjs) | 477 | `ac35f34c9114fd02` |
| [S7](../../../tests/browser/journeys/85-studio-authoring.cjs) | 620 | `de25e4e44a95df10` |
