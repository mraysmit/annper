# annper

This repository is the planning and implementation workspace for annper,
a metadata-driven web platform.

The end-user interface is annper Workspace; the metadata administration tool
is annper Studio.

annper is documentation-first. No implementation may be treated as conformant until the applicable functional requirements, decisions,
and phase exit criteria have approved evidence.

## Repository map

| Location | Contents |
|---|---|
| [docs/controlled/](docs/controlled/) | Five authoritative documents in the [document register](docs/controlled/annper-document-control.md#3-document-register) |
| [docs/generated/](docs/generated/) | Requirements traceability generated from the controlled sources |
| [docs/guides/](docs/guides/) and [docs/handover/](docs/handover/) | Practical guidance and project handover |
| [docs/plans/](docs/plans/), [docs/design/](docs/design/) and [docs/tasks/](docs/tasks/) | Implementation plans, working designs and backlogs |
| [docs/reviews/](docs/reviews/) | Dated findings, verification records and screenshots |
| [baseline/](baseline/README.md) | Legacy source inventory and checksums |
| [prototype/](prototype/) | Offline Workspace and Studio reference pages and sample data |
| [spikes/modularity/](spikes/modularity/README.md) | Isolated experiment with its own build and tests |
| [scripts/documentation/](scripts/documentation/) | Document generation and validation |
| [tests/contracts/](tests/contracts/), [tests/fixtures/](tests/fixtures/) and [tests/browser/](tests/browser/) | Reference tests, shared fixtures and the browser runner that also drives the demo |

## Production implementation

The [working implementation plan](docs/plans/PLAN-2026-12-19-production-implementation.md)
maps the design and both mockups to work packages, decisions and release
evidence. The [first slice backlog](docs/plans/PLAN-2026-12-19-first-production-slice.md)
details the proposed Order register and Customer records implementation
and its acceptance cases.

The [UI modularity design](docs/design/DESIGN-2026-12-20-ui-modularity.md) defines what
Workspace and Studio components may do. The [delivery tasks](docs/tasks/TASKS-2026-12-20-ui-modularity.md)
link the [source review](docs/reviews/2026-12-20-modularity/index.md) to implementation
steps and acceptance checks. See the [baseline](docs/reviews/2026-12-20-modularity/baseline.md)
and [test entry points](docs/reviews/2026-12-20-modularity/test-bridge.md) for M01 and M02.
The [runnable modularity spike](spikes/modularity/README.md) exercises M03–M15.
Its [verification record](docs/reviews/2026-12-20-modularity/spike.md) separates
local results from outstanding production work and approvals.

See the [original usability review](docs/reviews/2026-12-19-usability/index.html)
and [remediation and regression coverage](docs/design/TEST-DESIGN-2026-12-13-browser-tests.md#12-usability-remediation--19-december-2026).

## Controlled document set

The five documents in `docs/controlled/` have the following order of precedence.

1. [Functional specification](docs/controlled/annper-functional-specification.md)
   is normative for observable behavior, compatibility, and functional scope.
   It also holds the non-functional requirements (section 44) and the defect
   disposition register (section 31).
2. [Modern web system design](docs/controlled/annper-modern-web-system-design.md) is normative for
   the target web architecture, design-verification requirements, and
   implementation boundaries.
3. [Delivery and governance plan](docs/controlled/annper-migration-master.md) is
   normative for current status, sequencing, decisions, risks, quality gates,
   and the compact reference baseline. It links to authoritative functional and
   design detail instead of repeating it.
4. [Architecture decision records](docs/controlled/annper-architecture-decisions.md) preserve
   approved rationale, consequences, validation, and approvals. The master
   remains the live decision-status register.
5. [Document control](docs/controlled/annper-document-control.md) defines approval, versioning,
   precedence, and current baseline history.

The generated [requirements traceability matrix](docs/generated/annper-requirements-traceability.md)
is a derived controlled artifact, not another source of policy.

Superseded drafts are not kept in the working tree; git history is the archive
(the 0.1 design and plan drafts were last present at commit `bb1991a`).

## Live automatic demo

On Windows, double-click [Start-Annper-Demo.cmd](Start-Annper-Demo.cmd)
with Node.js 22 or newer and Chrome or Edge installed. From a terminal
with `ANNPER_BROWSER` set, use `node tests/browser/run.cjs --demo`.

The browser opens the ordinary Workspace and Studio pages in a temporary
profile. Watch the pointer, click ring, typing and result captions. The
journey uses the visible Prototype tools to simulate service failures and
switches sample identities in Studio. It cancels at the publication dialog.
The prototype uses in-memory sample data.

Choose **Topics** (Alt+G) to jump to any of 10 examples. The menu pauses
playback. Click a topic, press 1–9 or 0 for the last one, or press Escape
to return. Changing topics opens a fresh sample page, closes the previous
one and continues from there. In-memory edits stay with their example.

| Topic | Start ID | What you can watch |
|---|---|---|
| 1 | `orders` | Inspect and filter orders, choose a customer, create and remove a temporary customer |
| 2 | `tools` | Pin a shortcut, save and reuse a filter, search, sort, group and acknowledge messages |
| 3 | `stock` | Update stock, assign a product and inspect the regional tree |
| 4 | `analysis` | Fix an invalid rate, run repricing, filter a chart and prepare an export |
| 5 | `risk` | Switch application, edit a risk and compare a passing limit check with a breach |
| 6 | `recovery` | Resolve conflicting edits and retry an uncertain save safely |
| 7 | `design` | Change shell options, create and preview navigation, rename a field and check its audit trail |
| 8 | `data` | Check a connection, edit query and export settings, fix a duplicate code and compare versions |
| 9 | `access` | Create and assign a draft role, inspect Studio identities, applications and system settings |
| 10 | `release` | Rename a screen, validate, record three sample reviews and cancel at confirmation |

For example, `node tests/browser/run.cjs --demo --topic stock` starts at
inventory and continues through the remaining topics. The 35 chapters
exercise all nine sample Workspace screens and visit all 18 Studio pages.
Printing, detached windows, scheduling, rollback and retirement remain
outside the tour. See the [coverage notes](docs/design/TEST-DESIGN-2026-12-13-browser-tests.md#live-browser-journey).

Choose **Pause** (Alt+P), **Next step** (Alt+N), or the speed button.
**Take over** (Alt+T) ends automation and leaves the application usable.
Close the demo browser when finished. Run the launcher again to start over.
The [earlier player](prototype/annper-demo.html) is preserved for reference.

[Accessibility walkthrough and remaining checks](docs/reviews/2026-12-19-usability/index.html#assistive)

## Reference implementations of the layouts

- [Open the annper Workspace runtime mockup](prototype/annper-web-mockup.html).
  It demonstrates the end-user shell, navigation with personal shortcuts,
  tabs, addressable routes, Detach and Reattach, all seven screen families,
  the generic controls and field types, CRUD with conflict and
  unknown-outcome states, filtering with saved filters, lookup, master-detail,
  actions, tree/detail, junction editing, charts, the six message types,
  personalization, export jobs, the print document, About and support
  diagnostics, responsive layout, and light/dark themes.
- [Open the annper Studio administration mockup](prototype/annper-admin-mockup.html).
  It demonstrates metadata-driven application, navigation, screen, field,
  command, DataClass, connection and provider-catalogue, value-list, report,
  application-role and application-user (each owned by, and published
  with, its application), validation, impact-analysis, version-comparison,
  approval,
  publication, rollback, retirement, and audit configuration workflows, plus
  the separate Studio roles and Studio users that govern the tool itself.

Both prototypes run locally without a server or external assets. Each is one
HTML file that loads its metadata and representative data from
`prototype/config/`, one script per file, each assigning a single JSON value:
`workspace-sample.js` for the Workspace, and `studio-metadata.js` and
`studio-fixtures.js` for Studio. Keep the `config` folder beside the pages
and edit the configuration there. Workspace also loads
[`workspace-validation.js`](prototype/workspace-validation.js) from beside its HTML file.
The prototypes are the reference
implementations of the target layouts and of the authoring workflow. The
sample application inside the runtime mockup (Operations Hub and Risk &
Controls) is the proposed first application, pending Gate B confirmation. They are
non-normative for behavior: where they and the design differ, the design
governs (delivery and governance plan, section 2.3).

## Guides

Working guides restate part of the controlled set for the people who use it.
They are not controlled documents; where a guide and a controlled document
differ, the controlled document governs.

- [Deployment guide](docs/guides/annper-deployment-guide.md): how an application
  configuration, with its application roles and application users, is
  published from annper Studio to annper Workspace, for the first time and afterwards.

## Reference source

Set `LEGACY_SOURCE_ROOT` to the root of the read-only reference source tree.
The reviewed snapshot is identified by the checksum baseline under `baseline/`
and described in the delivery and governance plan, section 9. The tools embed
no share or machine path; when the root is unreachable, the generator reuses
the committed baseline and the validator reports source-path checks as skipped.

The reference source is never built, run, or modified.

## Generation and verification

Run these commands from the repository root. The generator reuses the committed legacy checksums with `-SkipBaseline`.

```powershell
pwsh scripts/documentation/Build-ControlledArtifacts.ps1 -SkipBaseline  # regenerate traceability
pwsh scripts/documentation/Test-Documentation.ps1          # validate the controlled document set
node tests/contracts/Test-Mockups.cjs                # contract regressions for both prototypes, that they agree, and the configuration digests
node tests/contracts/Test-Validation.cjs             # relocated validator and a deliberately missing rule
node tests/browser/run.cjs --coverage       # prototype journeys in Chrome or Edge
```

Set `ANNPER_BROWSER` to the executable path for Chrome or Edge. The runner
exits with code 2 if the variable is missing, 1 for a failed run and 0 for
a passing run. Add `--coverage` to list unexecuted named functions. Use
`--only "Live walkthrough controls" --steps` to check playback, topic
switching and takeover separately from the 35 chapters.

## Current status

- Functional specification: Controlled working baseline 0.21; framework and
  metadata-schema scope defined; applications are authored
- Modern web system design: Controlled working baseline 0.19; complete,
  technology-neutral logical design
- Migration master: Controlled working baseline 0.23
- Architecture decision records: Controlled working baseline 0.4
- Document control: Controlled working baseline 0.20
- Phase 0 remains active. All 300 reference files matched the baseline on
  19 December 2026. Gate A awaits approval of [ADR-009](docs/controlled/annper-architecture-decisions.md#adr-009--canonical-reference-source-by-component).
- Production implementation awaits Gate C. The [modularity experiment](spikes/modularity/README.md) runs locally.
- Behavior decisions: all 38 defect dispositions, the browser-behavior
  decisions (D-017), and specialist scope (D-020, out of scope) are
  approved; see `docs/controlled/annper-architecture-decisions.md`
- Target UI: Modern web application selected (D-001); framework left open
- Sign-in: OpenID Connect with a server-side session (D-005)
- Data stores: engine-agnostic and configurable (D-013, D-004); first
  qualified engines selected at Gate C
- Stack, transport, and deployment topology: not decided, by design (D-001,
  D-002, D-003, D-007, D-008, D-014)
