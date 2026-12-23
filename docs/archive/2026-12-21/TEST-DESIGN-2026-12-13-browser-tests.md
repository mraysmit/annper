# Test Design: Prototype Browser Tests — 13 December 2026

> **Archived 21 December 2026.** Current guidance is in [Browser verification](../../TECHNICAL_DESIGN.md#browser-verification).

**Date:** 2026-12-13\
**Updated:** 2026-12-19\
**Author:** Mark Ray-Smith — Cityline Ltd\
**Status:** Draft for approval\
**Scope** — Browser journeys, session handling, stored state and configuration changes.

**Remaining checks** — Record desktop screen-reader feedback using the script in section 13.
Review the changes with the affected owners and repeat the display and assistive
technology checks against the production implementation.

This note is not a controlled document. Where it differs from the controlled
set listed in [document control](../../controlled/annper-document-control.md), the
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
reattach. Close the main window first and reattach in the surviving window.
Check that the selected product remains open and navigation works.
A modal dialog keeps focus until closed. Narrow the window: the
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

W10 to W12 were added in task D1, to cover what the old suite tested and the
journeys above did not (section 11).

**W10. Finding the way.** The skip link, and what the status bar shows.
Opening a screen that is already open brings its tab forward; Home shows the
welcome page. The navigation by keyboard, with type-ahead; its groups and the
navigation rail collapsed and resized by keyboard and pointer, and kept after
a reload. Pinning from a screen's heading; moving a shortcut with Alt+Arrow.
Addresses, and the browser's Back and Forward. Switching application with
unsaved changes. The user menu, F1, Alt+R, the system's dark or light setting,
and the browser asking before a page with unsaved changes is left. Support
diagnostics, and their refusal to anyone else. *FR-ACC-003, 004, 007, 019.*

**W11. The order register in depth.** Selection drives Edit and Delete;
paging and page size. The order form's checks, the row scope on a new order,
and closing a changed form. *(event)* A stale delete; unknown outcomes settled
either way; a rule broken on the service; a data error; a slow save; a
definition withdrawn while saving; a refresh cut off by a lost connection; a
failed and a refused load. A notice waits behind a dialog until dismissed.
Saved filters deleted; the customer lookup and the browse selector; a second
sort key with Shift; columns hidden and moved; export cancelled; Export all;
the printed document alone under print media, and the print address.
*FR-ACC-005, 007, 010, 011, 012, 014, 018.*

**W12. Records under contention.** Customer records: wrapping, addresses,
unsaved changes when moving on, a new customer's key, *(event)* conflicts and
unknown outcomes, and a renamed customer on the order register. For a
shared edit, verify the original, latest and proposed limits. Check Cancel
and Use latest. Choose Use mine in a second conflict, check that Save is
enabled, then save and refresh to verify the limit and telephone. Inventory:
stock checks, unsaved stock, *(event)* conflicts and unknown outcomes.
Customer products: the junction's rules, filtering, changing customer with
unsaved items, *(event)* a rejection and an unknown outcome. Regions: Space,
Home, End, type-ahead, the branch toggle, Refresh and a region's address.
*FR-ACC-005, 006, 011, 018.*

D1 also added steps to W1 (the theme change is announced), W5 (a running
action cancelled; *(event)* a refused action; an action found not committed),
W6 (the risk form's checks, a new risk, the register's filters), W7
(reattaching from the main window and by closing the separate one; the narrow
drawer keeps the keyboard and closes three ways) and W8 (one message marked
read; *(event)* the application's message boxes; sign-out asking about unsaved
changes).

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

S5 to S7 were added in task D1 (section 11).

**S5. Building a screen.** The database owner registers and checks a
connection; a credential written into it is refused. A DataClass, a value
list, a screen, a field and a report are created; duplicate IDs are refused,
and an item something else uses cannot be deleted. The navigation's groups and
items are added, moved, previewed and deleted. A command's shortcut is checked
by validation; the preview follows the chosen role; a field is moved and
deleted. The draft is shown as JSON, downloaded, edited and imported again;
the audit is exported. A narrow window has a menu. *Design §11.4.*

**S6. Application users and access.** Who may add users and roles. A user's
subject, uniqueness and email are checked; effective access explains what
the user may do; an override is saved and removed; role membership changes;
the user is removed. Someone who changed a candidate cannot approve it. Each
Studio role is offered only the controls it may use; the audit records
refusals and filters. *Design §15.6.*

**S7. Applications and versions.** Every page opens under its heading for
both applications. Each application keeps its own draft; the overview counts
its changes; a published version opens read-only; versions are compared.
Applications are created and deleted under their rules. A schedule in the
past is refused; an edit or a reason cancels a schedule. Only a configurator
rolls back; a clone replaces the draft; retiring the published version leaves
none active. A pending Studio role proposal is withdrawn. *Design §11.2,
§15.7.*

## 5. Session model (A3)

| Rule | How |
|---|---|
| One session per journey | A journey runs in one browser context and one window. Its steps share storage, open tabs and drafts |
| Returning-user pass | Every Workspace journey runs a second time in the context the first pass left. Each step declares what differs on return (a saved filter is already there; the theme is kept); anything else must be the same. Studio stores only its theme, so a Studio journey runs once; the theme's return is checked by "Workspace and Studio together" |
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
- Advance test time with `clock.advance(ms)`. The live demo and its
  controls use browser time.

### Browser errors, visibility and coverage

The runner checks exceptions, console errors and browser errors from
initial navigation through page cleanup, including events between steps.
Each missing-file case allows only the file-not-found network error for
the configuration URL it deliberately removed.

Use `is('in-view')` for controls that must be visible without scrolling.
It checks opacity, viewport bounds and hit testing at the centre and four
edges. W13 checks the first order and S8 checks Application, Version and
the Publish button and label. These samples supplement visual inspection.

Coverage combines identical page scripts from configuration copies with
the originals. The reference player total includes `demo-actions.js` and
`demo-player.js`. Live journeys contribute to Workspace and Studio.
Function counts describe execution only. A missing `ANNPER_BROWSER`
returns exit code 2 so automation can distinguish a skip from a pass.

On 19 December 2026, the full Chrome run passed 60 journey passes and
485 steps in 204 seconds with four workers. All 112 contract checks passed.
Separate runs against temporary copies confirmed three failures that the
previous checks missed. W12 detected Use mine returning the latest limit
on both visits. W13 reported a startup console error and exception. S8
rejected a transparent Version control when Version and Publish were hidden.

## 8. Corrections to the task list

- Task C4 is replaced with: "Workspace and Studio open together in one
  session" (section 5). Agreement between the two prototypes' configurations,
  including item 8, is checked by the contract tests in
  `tests/contracts/Test-Mockups.cjs`, which read both configurations directly.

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

Found in the Workspace by the journeys added in D1, each fixed:

9. Customise view showed the Status column's published width, 105 pixels, as
   invalid: its width field stepped by 10 from 60, so a screen reader
   announced an untouched default as an invalid entry. The field now takes
   any whole number from 60 to 480, which the dialog already accepted.
10. A problem notice already showing covered the buttons of a dialog opened
    later, as in Studio (finding 6). It is fixed the same way: notices
    already showing wait while a dialog is open; one raised in the dialog
    stays on top.
11. Every Workspace notice's button was named "Dismiss", so several notices
    gave several identical buttons. Each now names its message, as Studio's
    do.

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
| W5 | A refusal of the action | Refuses the action and says the person is no longer allowed. Stage C recorded that a refusal did not apply to actions, from the Prototype tools label "next load, refresh or save"; D1 found the label wrong and changed it to "next load, refresh, save or action" |
| W5 | — | Removing execute from the role removes the Repricing screen, which grants nothing else |
| S2 | A scheduled publication does not run if the scheduler has lost the role | It is cancelled when due, with a warning that says why |
| S4 | Refusals of a self-administered or self-decided grant | The dialog opens; the refusal comes when it is submitted, and the dialog stays open |

## 11. Comparison with the old suite (D1)

On 14 December both suites ran against the same prototypes, with every fix
above in place. Each old test was then traced to the journey step that now
tests the same behaviour, and the functions each suite runs were compared.

| | Old suite | Journeys |
|---|---|---|
| Size | 115 tests | 54 passes, 423 steps, with the harness tests |
| Result | 113 passed; the 2 Studio snapshots differ because of findings 4 and 5 | All passed, in each of three runs |
| Time, four at a time | 104 to 115 s | 107 s |
| Workspace functions run | 821 | 833 |
| Studio functions run | 876 | 899 |
| Functions only this suite runs | Workspace 2, Studio 0 | Workspace 14, Studio 23 |

The comparison first found the journeys well short: the old suite ran 100
Workspace and 247 Studio functions they did not, nearly all of Studio's
authoring. W10 to W12 and S5 to S7, and the steps added to W1 and W5 to W8,
close that gap. Tracing each old test then found nine checks the function
counts could not show, because the functions ran without the check, such as
a second sort key with Shift. Each is now a step. Of the two functions only
the old suite still runs, one is the check behind the browser asking before a
page with unsaved changes is left: W10 sees the browser ask, but the page has
gone before its coverage can be taken. The other is the reply a separate window sends when it is reattached;
W7 runs it when run alone, and which of two paths a reattach takes depends
on timing.

Dropped deliberately:

| Old test | Why |
|---|---|
| Baseline snapshots of the Workspace shell, each Workspace screen and every Studio page | Whole-region text snapshots fail on any wording change and do not say what matters (task list, section 1). The journeys check each screen's content and each Studio page's heading |
| The current navigation item's mark (`aria-current`) | Chrome's accessibility protocol does not report it, so no locator can read it |
| The message shown when the browser blocks a separate window | A browser cannot be made to block a window the person opens; the old test replaced `window.open` in the page |
| A risk title over 120 characters reported on its field | A person cannot type more than 120 characters into the field; W6 checks that it stops there |
| Message boxes of each severity open over Prototype tools | The severities differ only in their icon; W8 checks every button set |

Moved: the check that each configuration file holds the data recorded for it
is now a contract test in `tests/contracts/Test-Mockups.cjs`.

Where each old test is now:

| Old tests | Now |
|---|---|
| Start-up, skip link, status bar | W1, W10 |
| Navigation: tabs, Home, keyboard, groups, rail, splitter, shortcuts | W1, W10 |
| Tabs by keyboard; closing with unsaved changes | W7 |
| Addresses, Back and Forward; switching application with unsaved changes | W10, W12 |
| Detach and reattach, from either window or by closing | W7 |
| User menu, Help, F1, About, focus return | W1, W7, W10 |
| Support diagnostics | W10 |
| Messages, the six message types, message boxes | W8 |
| Export jobs, Export all, print view, print media, print address | W3, W11, change runs |
| Theme: switching, announcing, keeping, following the system | W1, W10 |
| Narrow layout and drawer | W7 |
| Lost connection, sign-out, expiry, start-up failures | W2, W8, W11 |
| Order register: scope, sorting, paging, selection, view, form, conflicts, unknown outcomes, failures, filters, search, lookups | W3, W9, W11 |
| Customer records, Inventory, Customer products, Regions | W4, W12 |
| Repricing, limit check, sales chart, risk register | W5, W6 |
| Studio: pages, drafts per application, versions | S1, S7 |
| Studio: navigation, screens, fields, commands, DataClasses, connections, value lists, reports | S1, S5 |
| Studio: application roles and users, overrides, controls per Studio role | S3, S6 |
| Studio: undo and redo, JSON, preview, About, validation, impact, comparison, audit | S1, S5, S6, S7 |
| Studio: publication gates, approvals, scheduling, rollback, retirement, cloning | S2, S6, S7 |
| Studio: Studio roles and users, withdrawn proposals | S4, S7 |
| Studio: import and export, narrow layout, applications | S5, S7 |

## 12. Usability remediation — 19 December 2026

The [original review](../../reviews/2026-12-19-usability/index.html) records the
pre-change screens and reproduction steps. Finding IDs in the first column
belong to the review. Journey IDs in the last column belong to this test
design. The working acceptance cases are in functional specification
section 33.1. Section numbers in the middle column refer to the
[system design](../../controlled/annper-modern-web-system-design.md).

| Finding | Observable result to check | Design and acceptance coverage | Regression evidence |
|---|---|---|---|
| W1 | Keep a phone edit and the newer credit limit. For conflicting limits, cancel or choose a value before saving. | §22, WDES-005, AT-FR-ACC-011 | W12, RT-10 |
| W2 | Enter leaves the draft intact. Cancel is the default for destructive reload. Confirm shows current data. | §22, AT-FR-ACC-011 | W12 record and stock cases |
| W3 | A status lookup settles the original request. Retry guidance follows the draft across tabs. | §22, WDES-020, AT-FR-ACC-018 | W11, W12, RT-12 |
| W4 | A full first order fits at 911 × 512, 960 × 540 and 683 × 384. Scroll to Owner with the key still visible. | §8.5, AT-NFR-UI-001 | W13 |
| W5 | Remove a named criterion or clear a collapsed zero-match view. Focus returns to results. | §8.5, AT-FR-ACC-010 | W3 saved filters, W13 |
| W6 | The named picker and Enter both open search. Escape returns to the form. | §8.7, AT-FR-ACC-005 | W3, W4, W11, W13 |
| W7 | Tab reveals Skip to rows. Enter focuses the first selectable order. Sorting and paging remain available. | §8.5, AT-NFR-ACC-001 | W3, W11, W13 |
| S1 | Rechecking an identical draft retains eligible reviews. Rule changes or a revoked and reissued grant cannot carry an old approval forward. | §11.2, WDES-019 | S2 and Studio 11.2 contract checks |
| S2 | The drawer owns focus, wraps Tab both ways, restores the opener or focuses the chosen heading. | §11.4, AT-NFR-ACC-001 | S5, S8 |
| S3 | Three approvals with no reason give a direct link to the missing input. Removing a reason updates readiness. Activation still requires confirmation. | §11.2, WDES-007, WDES-019 | S2 |
| S4 | A refused release focuses the current requirement. Resolving it clears the obsolete notice. | §11.2, AT-FR-INV-008 | S2 |
| S5 | Selecting a screen focuses its caption. Edit, undo, redo, preview and return to the same list item. | §11.4, AT-NFR-UI-001 | S8 |
| S6 | Version and Publish stay legible at widths of 390, 683 and 960 CSS pixels. Confirmation names the environment. | §§11.2 and 11.4, AT-NFR-UI-001 | S2, S7, S8 |

Run `node tests/contracts/Test-Mockups.cjs` and the full `node tests/browser/run.cjs`
with `ANNPER_BROWSER` set. Use `--only usability` for W13 and S8 alone.
These are prototype regressions with simulated service outcomes. Gate
evidence still requires owner review, checks against the replacement
service, the display matrix and manual assistive-technology testing.

## 13. Accessibility and automatic demo

On 19 December 2026 the browser harness delivered keyboard input in Chrome
159.0.8154.59 on Windows. The evaluator inspected focus and accessibility
trees between steps and checked screenshots under emulated forced colors
and reduced motion. See the [results and captures](../../reviews/2026-12-19-usability/index.html#assistive).
The browser exposed the lookup description, alert-dialog values, modal drawer,
heading focus and publication reason. The accessible action names and Studio
contrast were corrected during the review.

The separate axe-core 4.14.1 scan used the tags `wcag2a`, `wcag2aa`,
`wcag21a`, `wcag21aa` and `wcag22aa`. The player and each of the twelve
examples were checked individually with nested-frame scanning disabled.
After correction no violations were reported for this selection. Sampled
CSS sizes included 683 × 384, 911 × 512, 960 × 540 and 1366 × 820.
Automated scans alone cannot close AT-NFR-ACC-001.

### Live browser journey

Run `node tests/browser/run.cjs --only "Live walkthrough controls" --steps`
to operate the presentation through browser input. This separate journey
checks pause, speed selection, holding one result, resuming, menu dismissal,
replay with refresh paused and switching to topics 3, 8 and 10. After Take
over it verifies that automation stops and the viewer can navigate Studio.

Run `node tests/browser/run.cjs --demo` for the visible walkthrough or
`node tests/browser/run.cjs --only "Live Workspace" --steps` for regression.
Both use the same [journey](../../../tests/browser/journeys/96-live-demo.cjs). The
regression run skips presentation holds and intermediate mouse positions.
Both use real browser timers, the ordinary application pages, a fresh
profile and the same accessibility locators and expected outcomes.

Check all 35 chapters across the [ten topics](../../../README.md#live-automatic-demo).
Append `--topic stock` to the focused regression command to run only stock.
With `--demo`, the same option starts there and continues to the end.
Open Topics with Alt+G, check that playback stops, press Escape to return,
then choose 3, 8 and 0 in successive menus. Check that a fresh page opens
for inventory, data configuration and release respectively. Verify that
restarting orders while refresh is paused resumes the normal order path.

| Area | Journey evidence |
|---|---|
| Workspace grid and field | Select and edit an order, restore an empty grid, choose a customer, create and remove a temporary local customer, compare the entire remaining customer list. |
| Workspace tools | Pin and unpin, return from Home, save and reapply a filter, search, sort, group, reset, read and acknowledge notices. |
| Workspace master-detail, junction and tree | Change product, save and refresh stock, assign a customer product, verify permissions and inspect a region and its parent. |
| Workspace action and chart | Reject and correct a rate, confirm the local action, change the chart period, inspect three data rows and wait for a download link. |
| Risk & Controls | Edit a rating, check a position below the desk limit and repeat above the limit. Verify the headroom and excess. |
| Recovery | Arm conflict and unknown outcomes through Prototype tools, merge independent edits, resolve overlapping changes and confirm non-commit before retrying. |
| Studio design | Application, Navigation, Screen designer and Audit history. Undo a shell change, add and preview a navigation item, rename a field and trace redo. |
| Studio data | Connections, DataClasses, Reports & export, Value lists, Validation, Impact analysis and Versions & publish. Correct a duplicate, inspect impact and verify the timeout diff. |
| Studio administration | Application roles, Application users, Studio roles, Studio users, All applications and System. Create and assign a draft role, inspect separate administrative rights and review system boundaries. |
| Studio release | Revalidate, inspect Overview, enter each sample review under a distinct identity, check the confirmation remains unchecked and compare versions after cancellation. |

Count coverage by the nine configured Workspace screens, their seven
screen families and the 18 Studio destinations. A visit does not establish
coverage of every command or production requirement. The tour omits
detached windows, printing, complete export file verification, many
interruption paths, actual publication, scheduling, rollback and retirement.
The specialist regression journeys retain their own checks for these paths.

Verify the click ring
tracks browser input and that the caption clears the next control. Check
Pause, Next step, Resume and Take over. When the user takes control the
page must stay open and automation must stop.
See the [live captures](../../reviews/2026-12-19-usability/index.html#demo).

### Earlier player retained for reference

Run `node tests/browser/run.cjs --only "Automatic demo" --steps` with
`ANNPER_BROWSER` set. The journey covers pause, manual navigation,
the transcript, replay, narrow layout, reduced motion, conflict recovery,
uncertain outcomes, validation and the unpublished candidate. The player
clock runs under test control. Embedded previews run their own timers.
The interactive states are checked separately through their public routes.

The revised player journey measures the visible pointer before and after
travel, checks the labelled press, verifies that Next step holds the result
and tests Back, typing and keyboard focus. It follows all 33 actions at
double speed, waits for the result after each, checks that the player stays
in view and verifies Replay after cancellation. Preview error states stop
the walkthrough. Chrome captures at 1366 × 768 and 390 × 844 exposed
scrolling outside the preview and a pointer covering entered text. These checks apply only to the reference player.

### Outstanding desktop screen-reader verification

The desktop host did not connect after retries. Narrator speech was not
observed. For each case below, record the screen-reader and browser versions,
navigation mode, keys, actual words, repetitions, missing feedback and outcome.
Open each interactive example in its own tab from the player.

1. From the order register, follow both skip controls. Check that the first
   checkbox announces the order ID and state. Sort a column and verify its
   direction. Clear an empty result and listen for the new count.
2. Open Add order. Verify the required Customer field and search instructions,
   result count and focus return after Escape. In the shared-edit case,
   check all three values and default Cancel without an unintended write.
3. Check a pending save twice. Verify the distinction between pending,
   committed and retryable responses, including after switching tabs.
4. In narrow Studio verify that browse and focus modes stay in the drawer.
   Check destination, caption and release-reason focus. Confirm the resolved
   blocker stops being announced and no confirmation appears prematurely.
5. Traverse the paused demo and transcript. Check that each manual scene is
   announced once, embedded previews remain silent and playback stays paused.
