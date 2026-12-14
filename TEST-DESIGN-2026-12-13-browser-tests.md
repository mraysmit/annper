# Test Design: Prototype Browser Tests — 13 December 2026

**Date:** 2026-12-13\
**Author:** Mark Ray-Smith — Cityline Ltd\
**Status:** Draft for approval\
**Scope:** Stage A of [the browser test task list](TASKS-2026-12-13-browser-tests.md): what the replacement browser tests cover, as user journeys, and how sessions, stored state and configuration changes are handled

This note is not a controlled document. Where it differs from the controlled
set listed in [document control](docs/annper-document-control.md), the
controlled documents govern.

## 1. Sources

| Source | Used for |
|---|---|
| Functional specification §33 | The 19 acceptance scenarios, FR-ACC-001 to FR-ACC-019 |
| Functional specification §5 | Actors |
| System design §11.2, §11.4 | Studio versions, publication, authoring |
| System design §12.6, §16 | Preferences and how stale ones are handled |
| System design §15.6, §15.7 | Application roles and users; Studio roles and users |
| Delivery and governance plan §3.4 | Test rules: no mocking frameworks; golden files must not hide behaviour |

## 2. What the prototypes can show

These facts limit what a browser test can exercise. Each was checked in the
prototypes and their configuration files.

| Fact | Consequence |
|---|---|
| The Workspace has one person, Alex Smith: operations editor scoped to region EU, and risk manager | Workspace journeys are Alex's. Other people's actions arrive as external events |
| The Workspace can start as `not-a-user`, `inactive` or `no-role` through `?access=` | Refused access is testable at startup |
| Prototype tools simulate only external events: slow response, validation failure, conflict, unknown outcome, connection lost, data error, forbidden, definition withdrawn; six message types; an expired session; another user's change; a restart with refused access | Rule 8 of the task list is satisfiable: nothing a user can do needs the tools |
| Prototype tools cannot change the person's permissions during a session; "forbidden" refuses only the next request | Losing a permission is tested through a configuration-change run (section 6) |
| "Change the first order as another user" always changes ORD-1042, which is outside Alex's EU scope, so Alex cannot see the change | The conflict step in W3 needs this fixed in the prototype first (section 9, finding 2) |
| Workspace preferences are kept in `localStorage` under `annper-workspace-preference-service`, one record per subject; Studio keeps its theme under `annper-admin-theme` | Stored state survives reload and sign-out, and is what a returning user brings |
| The Workspace already reports stale preferences: a banner "Some saved view settings were not applied" with a count, and "(no longer listed)" for a value no longer in its list | The configuration-change runs have defined expected behaviour |
| Studio and the Workspace share no data: each reads its own configuration file | A Studio publication cannot be seen in the Workspace. Task C4 in the task list is wrong and is corrected in section 8 |
| Not in the prototypes: changed-cell flash, cross-tab reports, logical delete, joins across two source types, redirected startup configuration, logging sinks | The matching scenarios cannot be shown (section 3) |

## 3. Acceptance scenarios against the prototypes (A1)

**Shown** means a journey covers it. **Partly** means a journey covers the
part named. **Not shown** means the prototype has nothing to test.

| Scenario | Disposition | Journey |
|---|---|---|
| FR-ACC-001 Startup from default and redirected configuration | Partly: default start, splash, start failure, a missing configuration file. Redirected configuration is not shown | W1, W2 |
| FR-ACC-002 Valid, invalid, inactive user; no applications; default application | Shown | W1, W2 |
| FR-ACC-003 Navigation, application switching, personal menus | Shown, as the web navigation | W1 |
| FR-ACC-004 Tabs, resizing, detach (web equivalent under D-017), modal pop-ups, controlled shutdown | Shown | W7, W8 |
| FR-ACC-005 Every screen type and every field type | Shown: seven screen families; field types text, lookup, select, date, datetime, currency, number, boolean, textarea, label, hidden, subscreen, action | W3, W4, W5, W6 |
| FR-ACC-006 Control contracts: defaults, keyboard, enabled, locked and visible states, failures, preference round trips | Partly: the contracts the web controls have | W4, W7 |
| FR-ACC-007 Toolbar, title, splitter, navigation, security-driven commands, record-state captions, splitter persistence | Partly | W3, W7 |
| FR-ACC-008 Removing each protected toolbar capability | Shown, through configuration-change runs that remove each capability from Alex's role | Section 6 |
| FR-ACC-009 Dynamic parameters and parameter-driven subkeys | Partly: sales criteria and the inventory detail parameter | W4, W5 |
| FR-ACC-010 Filters, search, sorting, grouping, saved and reset layouts | Shown | W3 |
| FR-ACC-011 Insert, update, delete in grid, field, master-detail and junction; keys; audit stamps; conflict | Shown, except logical delete | W3, W4 |
| FR-ACC-012 Cache, refresh, auto-refresh, invalidation | Partly: refresh, auto-refresh, dataset invalidation and refresh messages | W3, W8 |
| FR-ACC-013 Joins across two source types | Not shown | — |
| FR-ACC-014 Reports, chart, Excel export, export all, print preview | Shown, except cross-tab | W3, W5 |
| FR-ACC-015 Changed-cell flash | Not shown | — |
| FR-ACC-016 All message types, future delivery, polling changes | Shown | W8 |
| FR-ACC-017 Logging failure isolation | Not shown | — |
| FR-ACC-018 Missing or invalid metadata, missing value list, unavailable service, timeout and reconnect, rollback | Partly: through the simulated failures and the configuration-change runs | W5, W8, section 6 |
| FR-ACC-019 Accessibility, localization, keyboard, high DPI, reliability, security, performance | Partly: keyboard-only use, accessible names (every locator is one), en-GB formats, narrow and wide layouts. Performance targets are not measurable in a prototype | W7, all |

Studio is not covered by the FR-ACC scenarios, which are about the runtime.
Its journeys trace to system design §11.2, §11.4, §15.6 and §15.7.

## 4. Journeys (A2)

A journey is one person's session, run in order in one window. Each step
names the behaviour it checks; a failing step names it. Steps marked
*(event)* use Prototype tools for something outside the user's control.

### Workspace

**W1. Starting the day.** Start; the splash gives way to the default
application, Operations Hub. Find screens through navigation. Add two personal
shortcuts, reorder them, remove one. Switch to Risk & Controls and back; the
open work of each application is kept. Open Help and About. Change the theme.
*FR-ACC-001, 002, 003.*

**W2. Refused access.** Start as not a user, as inactive, and with no role;
each start says why and offers nothing it should not. A missing configuration
file is reported on the splash. *FR-ACC-001, 002.*

**W3. Working the order register.** Open Orders. Filter by text and date,
search, sort on two columns, group; save the filter and the layout; reset
the layout. Add an order; the service allocates its key and audit stamp.
Edit an order in region EU. An order outside EU cannot be changed, and the
refusal says why. *(event)* Another user changes the open order: saving
reports the conflict and offers the choices. Delete an order. Refresh;
auto-refresh counts down and refreshes. Export the register; print-preview
it. *FR-ACC-005, 007, 010, 011, 012, 014.*

**W4. Customer and stock records.** Customer records: every field type,
validation messages on the fields, a lookup, a value list. Inventory
(master-detail): moving through masters updates the detail; insert and edit
a detail row. Associations (junction): add and remove members. Regions
(tree/detail): expand, select, edit. Keyboard-only through one form.
*FR-ACC-005, 006, 009, 011.*

**W5. Actions and charts.** Repricing: the action asks for confirmation and
reports its result. *(event)* Validation failure on the field, refusal,
unknown outcome, data error with rollback. Sales: set criteria, see the
chart and its table, export. *FR-ACC-005, 009, 014, 018.*

**W6. Risk manager.** Switch to Risk & Controls. Risks register: edit a risk.
Limit check: run it and read the result. *FR-ACC-005.*

**W7. Working across windows.** Four screens open as tabs; move between them
by pointer and keyboard. Detach a screen into its own window, work in it,
reattach. A modal dialog keeps focus until closed. Narrow the window: the
layout changes and nothing is lost; widen it again. *FR-ACC-004, 006, 007,
019.*

**W8. Interruptions.** *(event)* Each of the six message types arrives,
including one that needs acknowledgement and a polling interval change.
*(event)* The connection is lost with a record being edited: the draft is
kept, Retry resumes it. *(event)* A definition is withdrawn from an open
screen. *(event)* A slow response keeps the busy state on screen. Sign out:
the session ends and says what was cleared. Sign in again. *(event)* The
session is ended by an administrator. *FR-ACC-004, 012, 016, 018.*

**W9. Refused during the session.** *(event)* The service refuses a save as
forbidden: nothing is saved and the message says so. Removing a capability
from the role is a configuration-change run (section 6). *FR-ACC-008.*

### Studio

**S1. Configuring a change.** Change a screen, a field, a command, a
DataClass, a value list and a report in the Operations Hub draft. Validate:
errors and warnings are listed and lead to their objects. See the impact of
the change and compare the draft with the published version.
*Design §11.4.*

**S2. Review and publication.** Three different people give the three
approvals; one person cannot give two. Publish; the release records who
published it. Schedule a publication; it runs as its scheduler when due, and
not at all if the scheduler has lost the role. Roll back; retire a version.
*Design §11.2.*

**S3. Application roles and users.** Create a role with field and row
policies; assign it to a user; each travels with the application's draft and
is published with it. *Design §15.6.*

**S4. Studio access.** A Studio role is granted only when two people agree;
nobody administers themselves; a role holder cannot be removed while it
matters. Studio's own access audit records each step. *Design §15.7.*

## 5. Session model (A3)

| Rule | How |
|---|---|
| One session per journey | A journey runs in one browser context and one window. Its steps share storage, open tabs and drafts |
| Returning-user pass | Every Workspace journey runs a second time in the context the first pass left. Each step declares what differs on return (a saved filter is already there; the theme is kept); anything else must be the same |
| Reload and re-entry | W1, W3 and W8 reload, and sign out and in, inside the journey, and check what survives and what is cleared |
| Workspace and Studio together | One journey opens both in tabs of one window and works in each: neither's stored state disturbs the other |
| Clean start | Only W1's first step, which checks a first-time start, and only by clearing storage explicitly |
| Parallel runs | Journeys are spread over workers; each worker has one window |

## 6. Configuration-change runs (A4)

The harness copies the prototype folder, applies one edit to a
configuration file, and opens the copy in a journey's context after the
returning-user pass, so the stored preferences were saved against the
original configuration.

All `file://` pages are expected to share one storage origin in Chrome, so
the copy sees the original's preferences. Task B1 confirms this first. If it
is not so, the harness copies the stored preferences into the copy's context
instead.

| Case | Expected, from the source |
|---|---|
| A grid field used by the saved columns, widths, sort or group is removed | The screen opens; the banner reports the settings not applied, with their count; Reset restores published defaults (design §16; prototype) |
| A value-list entry used by a stored record is removed | The value is kept and shown "(no longer listed)" (prototype) |
| A field used by a saved filter is removed | Applying the filter ignores that criterion (prototype). The design also requires it to be reported; the prototype does not (section 9, finding 1) |
| A screen that has a personal shortcut is removed | The shortcut stays, marked unavailable, with Remove (decision 1) |
| The application last used is removed or the person loses access to it | the default application opens with a notice that the last one is no longer available, or access is refused if there is none (FR-ACC-002; decision 2) |
| Each protected capability (insert, update, delete, export, print, execute) is removed from Alex's role in turn | The matching commands are gone from the toolbar, menus and keyboard; reading still works (FR-ACC-008) |
| A field is made unreadable for Alex's role | It disappears from grid, form, export and print |
| The person is made inactive | As W2's inactive start |
| A caption or label is changed | The new text appears everywhere the old one did |

## 7. Conventions for writing the tests

- Locators: `byRole(role, name)`, `byLabel(label)`, `byText(text)`, from the
  accessibility tree. No CSS selectors, IDs or data attributes in tests.
- Assertions: on visible text, accessible state (enabled, checked,
  expanded, selected, focused), the address the user sees, downloaded file
  contents and print output. No reads of classes, internal variables or
  storage.
- Waits: `waitFor` a locator to appear, disappear, become enabled or show
  text.
- Steps: `step('saves the filter', async () => …)` inside a journey; one
  behaviour each.
- Time: advanced explicitly with `clock.advance(ms)`.

## 8. Corrections to the task list

- Task C4 is replaced with: "Workspace and Studio open together in one
  session" (section 5). Agreement between the two prototypes' configurations,
  including item 8, is checked by the contract tests in
  `tools/Test-Mockups.cjs`, which read both configurations directly.

## 9. Findings and decisions

Findings, to fix in the prototype before the tests that depend on them:

1. Applying a saved filter silently drops criteria on fields that no longer
   exist. System design §16 requires removed fields to be "ignored and
   reported". The test will expect a report.
2. "Change the first order as another user" changes ORD-1042, outside Alex's
   EU scope. It should change an order Alex can see.
3. Found while writing the change runs: the Workspace ignored the roles'
   field policies (system design §15.6), so a field made unreadable for a
   role still showed everywhere. The definitions the person receives now
   leave out the fields they may not read, with the criteria and summaries
   built on them, and mark read-only the fields they may not write; the
   service stand-in leaves unreadable fields out of every row it returns.

Decisions, made 13 December on the rule of design §16 that removed items are
ignored and reported, never allowed to break a page:

1. A personal shortcut to a removed screen stays in the list, marked
   unavailable, with Remove.
2. When the last-used application is no longer available, the default
   application opens with a notice saying so.

Found by the Studio journeys, each fixed in the Studio prototype:

4. At a window width of 1400 pixels or less, the Application, Version and
   Signed in as selects had no accessible name: their labels were hidden
   with `display:none`. They are now hidden visually only.
5. The side-by-side comparison reported a list that went from empty to one
   entry, such as a user's overrides, as "removed". An empty list is now
   treated as absent, so only its new entries are reported, as added.
6. A notice left from earlier covered the buttons of a tall dialog. Notices
   already showing when a dialog opens now wait until it closes; notices
   raised in the dialog stay on top.
7. Every version in the version history had buttons with the same names
   ("Retire", "Roll back to this version"). Each now names its version.
8. The theme button did not say which theme was on. It is now a toggle,
   "Dark theme", that reports whether it is pressed.

Found in the Workspace while writing the change runs, and fixed: a shortcut
to a removed screen stopped the Workspace starting. That defect came with
decision 1's first version and never reached a commit.

Findings 1 to 3 and decisions 1 and 2 are now in the Workspace prototype,
each checked by a configuration-change run. Decision 2 needed the last
application as a preference (system design §16 lists "last/default
application"); the Workspace now keeps it and opens it at a start without an
address.

## 10. Corrections from writing the journeys

Writing the Workspace journeys against the prototype corrected these points
of section 4. The journeys test what the prototype does.

| Journey | Section 4 said | The prototype does |
|---|---|---|
| W1 | Switching application keeps each application's open work | Switching closes the open screens, asking first about unsaved changes, and opens the other application's default screen |
| W2 | — | "Open" on a refused start opens the other application at its home, not at a screen |
| W3 | An order outside EU cannot be changed, and the refusal says why | Orders outside the person's row scope are not shown at all; that the service refuses them is a contract test (RT-15) |
| W4 | Inventory: insert and edit a detail row | Detail rows are edited only; the screen has no insert |
| W4 | Associations: add and remove members | Alex's role cannot remove a saved assignment; an unsaved one can be removed before saving |
| W4 | Regions: expand, select, edit | The tree is read-only: expand, collapse, select and read the detail |
| W5 | A refusal of the action | The simulated refusal applies to loads, refreshes and saves, not actions; W9 covers a refused save |
| W5 | — | Removing execute from the role removes the Repricing screen, which grants nothing else |
| S2 | A scheduled publication does not run if the scheduler has lost the role | It is cancelled when due, with a warning that says why |
| S4 | Refusals of a self-administered or self-decided grant | The dialog opens; the refusal comes when it is submitted, and the dialog stays open |
