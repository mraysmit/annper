# Plan: Externalise the Prototype Configuration — 13 December 2026

**Date:** 2026-12-13\
**Author:** Mark Ray-Smith — Cityline Ltd\
**Status:** Draft for approval\
**Scope:** Moving the configuration and sample data out of the two prototype HTML files, and the test coverage that must exist first to prove the move changed nothing

This note is not a controlled document. Where it differs from the controlled
set listed in [document control](../controlled/annper-document-control.md), the
controlled documents govern.

## 1. Summary

annper is configuration-driven, but each prototype embeds its configuration
in the page. To refine the mockups, the configuration should be data that can
be edited and reviewed on its own, separate from the code that runs it.

The configuration moves into `.js` files loaded with a `<script>` tag, so the
prototypes still open straight from disk with no server and no dependencies.

The order is fixed:

1. Commit the 13 December fixes, so the baseline is a known commit.
2. Build test coverage strong enough to detect any change in behaviour, and
   record the baseline with it.
3. Move the configuration. The move changes where the data lives, not what it
   is.
4. Revalidate: the same tests pass against the same baseline, unchanged.
5. Only then remediate item 8, which becomes an edit to configuration files.

## 2. Current state

| Prototype | Embedded block | Size | Top-level content | Read at |
|---|---|---|---|---|
| [annper-web-mockup.html](../../prototype/annper-web-mockup.html) | `mock-datasources` | 31 KB | platform, session, applications, screenDefinitions, valueLists, lookups, dataSources, messages, serverStandIn | line 991 |
| [annper-admin-mockup.html](../../prototype/annper-admin-mockup.html) | `admin-metadata` | 57 KB | configurations, platform, audit | line 810 |
| [annper-admin-mockup.html](../../prototype/annper-admin-mockup.html) | `admin-fixtures` | 20 KB | deployment, operations, administration, providerCatalogue, objectCatalogue, extensionRegistry, warningRules, tests, datasets | line 811 |

Each block is a `<script type="application/json">` element. Each page reads it
once with `JSON.parse(document.getElementById(...).textContent)`. The rest of
each file, about 270 KB, is logic and styling.

[Test-Mockups.cjs](../../tests/contracts/Test-Mockups.cjs) reads the same blocks out of the
HTML with its `json()` helper (lines 20–24). It extracts the logic by finding
functions with four-space indentation.

The two prototypes describe the same applications twice, in different shapes:
Workspace as runtime screen definitions, Studio as authored configurations.
This plan does **not** merge them. Merging them is the natural fix for item 8,
and it comes after this move.

## 3. Existing coverage and its gap

The 107 tests in `Test-Mockups.cjs` exercise extracted functions in Node:
validation, permissions, the simulated service and Studio's rules. They do not
open either page. The 13 December UI review found seven defects these tests
could not see, because each one lived in event handling, rendering or styling.

A move that breaks how a page loads its configuration would also pass every
existing test, because the tests read the configuration themselves. So the
existing tests cannot prove the move was safe. That is the gap Phase 1 closes.

## 4. Phase 0 — Commit the 13 December fixes

Commit the uncommitted prototype fixes, the new tests and the handover update.
The baseline in Phase 1 is recorded against that commit.

**Exit:** a clean working tree; `node tests/contracts/Test-Mockups.cjs` reports 107 passed.

## 5. Phase 1 — Coverage and baseline

All new tests follow the contributing rule: real implementations and
protocol-level fakes, no mocking frameworks. The browser is driven over the
Chrome DevTools Protocol with Node's built-in WebSocket, so no package is
added.

### 5.1 Configuration snapshot

Record a canonical digest of each of the three configuration blocks, as
parsed and re-serialised with sorted keys, in [the configuration fixture](../../tests/fixtures/mockup-baseline.json).
A test asserts that the configuration each page actually loads matches it.
After the move, the same digests must come from the `.js` files.

### 5.2 Browser test suite

*Update, 14 December 2026:* this suite proved the move, and was then replaced
by the user journeys in `tests/browser/`, which test the prototypes as people use
them ([task list](../tasks/TASKS-2026-12-13-browser-tests.md),
[test design](../design/TEST-DESIGN-2026-12-13-browser-tests.md)). The snapshots of
section 5.3 and the coverage gate of section 5.4 went with it. The
configuration digests of section 5.1 remain, checked by `tests/contracts/Test-Mockups.cjs`.

The original plan called for `Test-MockupsBrowser.cjs`, a dependency-free
headless driver based on the 13 December review. These were its requirements.

- fixes the clock and time zone through the protocol, so dates, "due in 30
  days" tiles and audit times are repeatable;
- fails on any uncaught page exception or console error;
- drives the page with real mouse and keyboard input.

It covers every feature the README claims, plus a regression test for each
13 December fix:

| Area | Planned tests |
|---|---|
| Workspace shell | start-up and splash, navigation (mouse and keyboard), shortcuts, tabs, routes and deep links, Detach and Reattach, application switching, user menu, Help, About, diagnostics, sign-out and expiry, connection lost and Retry |
| Workspace screens | each of the nine screens loads with the expected rows; sort, page, select; add, edit, delete; validation per field type; conflict, unknown outcome and withdrawn paths through the prototype tools; filters and saved filters; lookups; master-detail; actions; tree; junction; chart |
| Workspace output | six message types, export jobs, print view and print media, light and dark themes, 1024 px and 390 px layouts |
| Studio | every navigation section renders; create, edit and delete each kind of item; undo and redo; JSON view; validation; impact analysis; version comparison; approval, publication, scheduling, rollback, retirement; Studio roles and users restricting the UI |
| 13 December fixes | filter typing (text and date), print media, first toolbar click, dialog save on lost connection and on withdrawal, row scope, three different approvers, scheduled publication actor |

### 5.3 Rendered-output snapshots

For each Workspace screen and each Studio section, record the normalised
visible text and the set of enabled commands, with the clock fixed. After the
move, every snapshot must match exactly. This catches anything the targeted
tests miss, such as a label or row that silently changes.

### 5.4 Code coverage measure

Collect JavaScript coverage of each page's logic through the protocol's
precise-coverage profiler while the browser suite runs, and report it per
prototype. The figure is recorded with the baseline. It is a check on the
suite, not a target to chase: any function the suite never runs is listed and
either covered or explained.

**Exit:** on the Phase 0 commit, the contract tests, the browser suite and
the validator all pass; snapshots, configuration digests and the coverage
report are committed as the baseline.

## 6. Phase 2 — Move the configuration

### 6.1 Layout

```text
prototype/
  annper-web-mockup.html
  annper-admin-mockup.html
  config/
    workspace-sample.js      Workspace: applications, screens, sample data
    studio-metadata.js       Studio: configurations, platform, audit
    studio-fixtures.js       Studio: deployment, administration, catalogues, datasets
```

The first move keeps the three blocks as three files, one to one. A finer
split, such as one file per application, is a later decision, made when
item 8 merges the two descriptions.

### 6.2 File format

Each file is a single assignment of a pure JSON literal:

```js
window.ANNPER_WORKSPACE_SAMPLE = { ... };
```

The value must stay pure data: no comments, functions or computed values. A
test strips the assignment and parses the rest as JSON. This keeps the files
reviewable as configuration and lets them become fetched JSON later without
edits.

### 6.3 Steps

1. A one-off script writes each block to its file exactly as it is now.
2. Each `<script type="application/json">` block is replaced by
   `<script src="config/...js"></script>`, placed before the logic script.
3. Each page's one read line takes a copy of the global instead of parsing the
   element. Every variable name stays the same, so no other code changes.
4. If a configuration file is missing, the page shows a clear "configuration
   not loaded" message instead of failing with a script error.
5. The `json()` helper in `Test-Mockups.cjs` reads the `.js` files instead of
   the HTML. No test changes.
6. Detach opens the same page in a new window. Confirm the new window loads the
   configuration through the same relative path.
7. Update the README (lines 41, 49 and 58 call the prototypes single-file and
   say they embed their data). Governance plan §2.3 calls them
   "dependency-free", which stays true. Check whether the document-control
   register lists the README, and bump it if so.

Do not run a formatter over the prototypes: the tests find functions by their
four-space indentation.

## 7. Phase 3 — Revalidate

Run the unchanged suites against the Phase 1 baseline:

- configuration digests match;
- the browser suite and every rendered-output snapshot match;
- the 107 contract tests pass;
- coverage is the same or higher;
- `scripts/documentation/Test-Documentation.ps1` reports Errors : 0.

A change to any baseline file during Phase 2 or 3 means the move changed
behaviour, and it is investigated rather than re-recorded.

## 8. After the move

Item 8 is remediated as a change to the configuration files, with its own
baseline update recorded as an intended change: the configuration digests are
recorded again with `node tests/contracts/Test-Mockups.cjs --record-digests`. Done 14
December 2026: Studio now publishes the versions annper Workspace runs. The handover's open item
links here.

## 9. Decisions needed

| Decision | Recommendation |
|---|---|
| Browser location for the browser suite. CONTRIBUTING forbids machine-specific paths in build logic | `ANNPER_BROWSER` names the Chrome or Edge executable. If it is unset, the suite reports the skip and exits with code 2. |
| File split for the first move | Three files, one per current block, as in section 6.1 |
| Sharing the prototypes | They become a folder, not a single file. If a single shareable file is still needed, a small inlining step can produce one; not planned unless asked for |
