# Tasks: Replace the Prototype Browser Tests — 13 December 2026

**Date:** 2026-12-13\
**Updated:** 2026-12-19\
**Author:** Mark Ray-Smith — Cityline Ltd\
**Status:** Draft for approval\
**Scope:** Correcting the browser test suite for the two prototypes: its design, its harness and its tests

This note is not a controlled document. Where it differs from the controlled
set listed in [document control](../controlled/annper-document-control.md), the
controlled documents govern.

## 1. Why

The retired browser suite showed that moving the configuration out of
the HTML preserved behaviour. The following problems prompted its replacement.

| Defect | Effect |
|---|---|
| Written to raise function coverage, not from how annper is used | Tests follow the code's structure, not user tasks or the functional specification |
| A fresh browser context for every test | Every test is a first-time user with empty storage. Errors from state carried across a session, reloads, sign-out, Detach windows or a configuration change are never seen. Headed runs open a window per test |
| Assertions on implementation detail (`classList`, element IDs, `location.hash`, `disabled` flags) | Tests break on refactoring and pass when the user-visible behaviour is wrong |
| Locators on internal hooks (`#sideNav button[data-action="go"]`) | Nothing checks what a user or assistive technology can find |
| Whole-region text snapshots | Any wording change fails them; they do not say what matters |
| Waits on a guess that the page is idle | Timing-sensitive; not tied to what the user waits for |
| Clock only half controlled: `Date` is fixed, intervals run in real time | Real-time waits (a 15 s test) and a masked countdown in a snapshot |
| Several scenarios bundled in one test | A failure does not say which behaviour broke |
| States reached through the Prototype tools menu when a user could reach them | The path a user takes is not tested |
| Four modules from three authors, each with its own helpers, 46–61 KB each | Inconsistent and too large to review |
| Harness defects found only by accident (punctuation keys, drive-letter case in coverage, a gate on a fluctuating total) | The harness itself has no tests |

## 2. What stays

- `tests/contracts/Test-Mockups.cjs`, the 107 contract tests, and its checks that each
  configuration file is one assignment of pure JSON.
- The configuration digests, the proof the move kept the data identical.
- The current browser suite and `tests/fixtures/mockup-baseline.json`, only until the
  replacement passes (task D2).

## 3. Rules for the replacement

1. Tests come from the functional specification: the acceptance scenarios in
   section 33 (FR-ACC-001 to FR-ACC-019) and the actors in section 5.
2. A test is a user journey in one long-lived session. State carries forward
   through the journey; a clean start is chosen explicitly, never the default.
3. Elements are found by role, accessible name, label or visible text, as a
   user or screen reader finds them.
4. Assertions check what the user sees and can do, never internal state.
5. Each step checks one behaviour, and a failure names the step.
6. Waits are for a specific visible condition, with a timeout.
7. Time is fully controlled. Nothing waits on a real clock.
8. The Prototype tools menu is used only for events outside the user's
   control: a lost connection, another user's change, a withdrawn definition.
9. Coverage is a report that points at untested areas, not a target.

## 4. Tasks

Each stage is reviewed before the next starts.

### A. Design (a document; no code)

Drafted in [the test design](../design/TEST-DESIGN-2026-12-13-browser-tests.md),
sections 3 to 6, for review in A5.

- [x] **A1. Map the acceptance scenarios to the prototypes.** For each of
  FR-ACC-001 to FR-ACC-019, record what the Workspace or Studio prototype can
  demonstrate, what it cannot, and why.
  *Done when:* every scenario has a row and a disposition.
- [x] **A2. Write the journeys.** One per actor and task: for example an
  operations editor working orders across a day, a risk viewer, a Studio
  configurator, reviewer and publisher. Each journey lists its steps, what
  the user sees at each, and the FR-ACC IDs it covers.
  *Done when:* every in-scope scenario from A1 is covered by a journey step.
- [x] **A3. Define the session model.** Long-lived journeys; a returning-user
  pass that reruns the journeys against the profile the first pass left;
  configuration-change runs; Workspace and Studio open together in one
  session; which tests need a clean start, and why.
- [x] **A4. Define the configuration-change cases.** For example: a saved
  filter on a field that is removed, a shortcut to a screen that is removed,
  a value list entry that is renamed, a role that loses a permission. The
  expected behaviour comes from the specification; where it is silent, record
  the question instead of inventing an answer.
- [x] **A5. Review and approve the design.** Open questions decided 13
  December (test design §9).

### B. Harness

Built in `tests/browser/`: `browser.cjs` (sessions, windows, the test clock,
pop-ups, downloads, print, coverage), `locate.cjs` (locators, actions and
waits), `run.cjs` (journeys, passes, change runs) and `harness/` (the
harness tests, 27 steps; 33 from D1). Found while building: a pop-up shares its opener's
renderer, so setting its locale again never returns; a document being
navigated away cannot be paused at `pagehide`, but can at `beforeunload`,
which is where a reloading page gives its coverage.

- [x] **B1. One window per worker.** A worker's journey runs in one context
  and one window; extra pages open as tabs. A journey's profile can be kept
  for the returning-user pass.
  *Spike, 13 December:* every `file://` page has the origin `file://`, so a
  copied prototype folder reads the original's stored preferences. The first
  page of a context opens its window; later pages open as tabs in it. A
  background tab's accessibility tree is not kept current, so the harness
  brings a page to the front before working in it, as a user would.
- [x] **B2. Full clock control.** `Date`, `setTimeout`, `setInterval` and
  animation frames run on test time; tests advance it. Remove the real-time
  waits and the countdown mask.
- [x] **B3. Locators from the accessibility tree.** `byRole(role, name)`,
  `byLabel(label)`, `byText(text)`. A control a test cannot find by role and
  name is an accessibility defect in the prototype.
- [x] **B4. Waits on visible conditions.** `waitFor` a locator to appear,
  disappear, become enabled or show given text. Remove the generic idle
  heuristic from the test API.
- [x] **B5. Shared helpers in the driver.** Typing, keys, pop-ups and Detach
  windows attached automatically, downloads and print output. No helpers
  defined in test modules.
- [x] **B6. Coverage that survives navigation** (a page that reloads or signs
  in again), reported per prototype, with no pass/fail gate.
- [x] **B7. Tests for the harness.** Typing punctuation, file paths with
  either drive-letter case, clock control, pop-up attachment, locators.
  *Done when:* each harness defect in section 1 has a test.

### C. Tests

- [x] **C1. Write the journeys from A2,** one module per journey, against the
  rules in section 3. W1 to W9 and S1 to S4 are in `tests/browser/journeys/`.
- [x] **C2. The returning-user pass** over the same journeys. Every
  Workspace journey runs it. Studio stores only its theme, so from D1 each
  Studio journey runs once (test design, section 5).
- [x] **C3. The configuration-change runs** from A4. There are 23: every
  case in the design's section 6, each protected capability in turn, and a
  missing configuration file for each prototype.
- [x] **C4. Workspace and Studio together** in one session, each working
  without disturbing the other's stored state. The two prototypes share no
  data, so agreement between their configurations, including item 8, stays
  with the contract tests.
- [x] **C5. Headed runs** show one window per worker, and a run is watchable
  with `--workers 1`. Each session's window is held open by a first tab that
  names it, so the window stays between passes.

Stage C result, 14 December: 48 journey passes and 284 steps, all passing,
in about 72 seconds with four workers, in each of three runs. Writing the
journeys found eight prototype defects, all fixed (test design, section 9), and
ten points where the design described something the prototype does not do
(test design, section 10).

### D. Replace

- [x] **D1. Compare.** Run the old and new suites against the same
  prototypes. Every defect the old suite can detect is either detected by the
  new one or recorded as deliberately dropped, with the reason.
  *Done 14 December* (test design, section 11). The journeys first fell well
  short: the old suite ran 100 Workspace and 247 Studio functions they did
  not, nearly all of Studio's authoring. Journeys W10 to W12 and S5 to S7, and
  steps added to W1 and W5 to W8, close the gap; tracing each old test found
  nine more checks to add. Five old checks are dropped, with reasons. Writing
  the new journeys found three more prototype defects (test design, section 9,
  findings 9 to 11), all fixed, and corrected one point of section 10 (W5).
  The harness gained Back and Forward, typed addresses, the system colour
  scheme, a pointer drag, a file chooser, decorative text and an element's
  accessible value; and coverage is no longer lost when a pop-up opens.
- [x] **D2. Remove the old suite** along with the snapshot
  and coverage sections of `tests/fixtures/mockup-baseline.json`. Keep the
  configuration digests. *Done:* the old runner and its driver went too. The
  digests are checked by three contract tests in `tests/contracts/Test-Mockups.cjs`;
  `--record-digests` records them after a deliberate change.
- [x] **D3. Update the README, the handover and the configuration plan**
  (section 5.2 describes the old suite).
- [x] **D4. Then remediate item 8** against the new suite. *Done 14 December:*
  Studio's sample data now publishes the versions annper Workspace runs
  (Operations Hub 2026.09.2, Risk & Controls 2026.08.3), with new drafts
  2026.09.3 and 2026.08.4, and the audit records each publication. The
  contract tests and the Studio journeys follow the new version line, and the
  configuration digests were recorded again for this intended change.

Stage D result, 14 December: 54 journey passes and 423 steps, all passing,
in about 107 seconds with four workers, in each of three runs; the old suite
took 104 to 115 seconds. The 110 contract tests pass.

### Follow-up on 19 December 2026

- [x] Record the [original review](../reviews/2026-12-19-usability/index.html)
  and map its 13 findings to the [design and regression cases](../design/TEST-DESIGN-2026-12-13-browser-tests.md#12-usability-remediation--19-december-2026).
- [x] Implement Workspace W1–W7 and Studio S1–S6 in the HTML prototypes.
  Update the controlled specification, system design and generated traceability.
- [x] Exercise both prototypes with 112 contract checks and 56 browser
  journey passes covering 433 steps, including W13 and S8.
- [x] Add a 12-scene, keyboard-controlled automatic demo and a seven-step
  browser journey. Verify keyboard focus, forced colors and reduced motion
  and record the accessibility scan separately from screen-reader results.
- [x] Show a pointer, click ring, typing and observed results across all
  33 demo actions. Document speed, step and repeat controls and exercise
  the walkthrough at desktop and narrow widths.
- [x] Preserve the earlier HTML player as a reference. Launch the live
  walkthrough from the normal regression journey, including sample event
  setup and the three review decisions through visible controls.
- [ ] Verify spoken feedback with a desktop screen reader using the script
  in section 13 of the browser test design.
- [ ] Review the working changes with the affected owners. Repeat the
  display and assistive-technology checks on the implementation.

## 5. Decisions needed

| Decision | Recommendation |
|---|---|
| Where the design from stage A lives | [Browser test design](../design/TEST-DESIGN-2026-12-13-browser-tests.md) |
| Coverage as a gate | No. Report only (rule 9) |
| Keep the old suite after D1 | No. Remove it in D2 once the comparison is recorded |
| Clock control method | Fake timers injected into the page, as `Date` already is, so the pages are unchanged |
