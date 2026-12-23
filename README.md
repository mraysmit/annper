# annper

[User guide](docs/USER_GUIDE.md) · [Functional design](docs/FUNCTIONAL_DESIGN.md) · [Technical design](docs/TECHNICAL_DESIGN.md) · [Implementation plan](docs/IMPLEMENTATION_PLAN.md)

This repository is the planning and implementation workspace for annper,
a metadata-driven web platform.

The end-user interface is annper Workspace; the metadata administration tool
is annper Studio.

annper is documentation-first. No implementation may be treated as conformant until the applicable functional requirements, decisions,
and phase exit criteria have approved evidence.

## Repository map

| Location | Contents |
|---|---|
| [docs/](docs/) | Four working documents plus controlled sources, generated traceability and review evidence |
| [docs/controlled/](docs/controlled/) | Five authoritative documents in the [document register](docs/controlled/annper-document-control.md#3-document-register) |
| [docs/generated/](docs/generated/) | Requirements traceability generated from the controlled sources |
| [docs/reviews/](docs/reviews/) | Dated findings, verification records and screenshots |
| [baseline/](baseline/README.md) | Legacy source inventory and checksums |
| [prototype/](prototype/) | Offline Workspace and Studio reference pages and sample data |
| [server/](server/) | Java business logic, database adapters, shared startup, web server with API, background worker and tests |
| [ui/](ui/) | Production Workspace and Studio, with their shared client and controls |
| [spikes/modularity/](spikes/modularity/README.md) | Isolated experiment with its own build and tests |
| [scripts/documentation/](scripts/documentation/) | Document generation and validation |
| [tests/contracts/](tests/contracts/), [tests/fixtures/](tests/fixtures/) and [tests/browser/](tests/browser/) | Reference tests, shared fixtures and the browser runner that also drives the demo |

## Production implementation

Start with the [Java server, API and production UI plan](docs/IMPLEMENTATION_PLAN.md)
for the three layers, their responsibilities and the delivery sequence.

The [first slice backlog](docs/IMPLEMENTATION_PLAN.md#operations-hub-backlog)
details the proposed Order register and Customer records implementation
and its acceptance cases.

### Maven layout

Open the [root POM](pom.xml) in your IDE. It builds six modules together.

| Module | Contents |
|---|---|
| [core](server/core/) | Business rules and interfaces, grouped by Java package |
| [adapters](server/adapters/) | Database implementations, migrations and shared store tests |
| [startup](server/startup/) | Configuration and database wiring shared by both programs |
| [worker](server/worker/) | Background process |
| [ui](ui/) | Workspace and Studio assets |
| [host](server/host/) | Web server, REST API, architecture checks and acceptance tests |

The host depends on the worker only for tests. Maven runs the package dependency
checks during `test`. During `verify`, Failsafe tests both packaged programs.
The qualification experiment under `spikes/` has its own independent build.

### Build and run

You need JDK 25, with `JAVA_HOME` set to it, Maven 3.9 and Docker. The tests start
their own PostgreSQL 19 servers in Docker and remove them afterwards. The build
downloads Node, the UI packages and the PostgreSQL image, so the first run needs a
network connection. Run these commands from the repository root.

```powershell
mvn -T 1C clean verify                                       # build and check everything
mvn -pl server/core -am test                                # run core tests without Docker or Node
mvn -T 1C verify "-Dskip.npm" "-Dskip.installnodenpm"        # check the Java modules without rebuilding the UI
mvn -pl ui -am verify                                        # check and bundle the UI only
```

Both programs need a PostgreSQL 19 database for the platform's own data. Choose a
password, then make these settings in each terminal you use.

```powershell
$env:ANNPER_STORE_ENGINE = "postgresql"                      # the only supported engine so far
$env:ANNPER_STORE_URL = "jdbc:postgresql://localhost:5433/annper"
$env:ANNPER_STORE_USERNAME = "annper"
$env:ANNPER_STORE_PASSWORD = "<your password>"
```

This starts a database for local use. Its data stays until you remove the container
with `docker rm --force --volumes annper-platform`.

```powershell
docker run --detach --name annper-platform --publish 127.0.0.1:5433:5432 `
  --env POSTGRES_USER=$env:ANNPER_STORE_USERNAME --env POSTGRES_PASSWORD=$env:ANNPER_STORE_PASSWORD postgres:19-alpine
```

Start each program in its own terminal. Each one creates or updates the tables when
it starts. It stops with a message if a setting is missing or wrong, or if it cannot
reach the database.

```powershell
java -jar server/host/target/quarkus-app/quarkus-run.jar     # start the web server
java -jar server/worker/target/quarkus-app/quarkus-run.jar   # start the background worker
```

You can also supply a setting as a Java option, such as
`-Dannper.store.engine=postgresql`, or in `config/application.properties` below the
folder you start the program from. A Java option wins over an environment variable,
which wins over the file. Do not commit a file that holds a password.

The web server listens on this computer only. Open `http://localhost:8080/workspace/`
or `http://localhost:8080/studio/`. Both pages show only their name until the
[UI foundation](docs/IMPLEMENTATION_PLAN.md#first-production-work--d1) is built.
The health checks are at `/api/v1/health/live`, `/api/v1/health/ready`, which
includes the database, and `/api/v1/health/well`, which shows whether a worker is
running. Each response has an `X-Correlation-ID` header, and the log lines for that request
carry the same ID.

Back up the platform database with `pg_dump` before you install a new version. Each
[migration](server/adapters/src/main/resources/db/platform/) has an
[undo script](server/adapters/src/main/resources/db/platform-undo/)
that says how to run it.

The [UI modularity design](docs/TECHNICAL_DESIGN.md#component-boundaries) defines what
Workspace and Studio components may do. The [delivery tasks](docs/IMPLEMENTATION_PLAN.md#ui-acceptance-register)
link the [source review](docs/reviews/2026-12-20-modularity/index.md) to implementation
steps and acceptance checks. See the [baseline](docs/reviews/2026-12-20-modularity/baseline.md)
and [test entry points](docs/reviews/2026-12-20-modularity/test-bridge.md) for M01 and M02.
The [modularity experiment](spikes/modularity/README.md) exercises M03–M15.
Its [verification record](docs/reviews/2026-12-20-modularity/spike.md) separates
local results from outstanding production work and approvals.

See the [original usability review](docs/reviews/2026-12-19-usability/index.html)
and [remediation and regression coverage](docs/TECHNICAL_DESIGN.md#12-usability-remediation--19-december-2026).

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

## Document archive

Git history holds the 0.1 design and plan drafts at `bb1991a`. The following
working documents are available at `422dff7`. Read one with
`git show 422dff7:docs/handover/HANDOVER-2026-11-24.md`, substituting its path below.

| Archived path at `422dff7` | Current reference |
|---|---|
| `docs/handover/HANDOVER-2026-11-24.md` | [Current status](#current-status) and [migration master](docs/controlled/annper-migration-master.md) |
| `docs/plans/PLAN-2026-12-13-prototype-configuration.md` | [Prototype configuration](prototype/config/) |
| `docs/tasks/TASKS-2026-12-13-browser-tests.md` | [Browser test design and outstanding checks](docs/TECHNICAL_DESIGN.md#browser-verification) |
| `docs/plans/PLAN-2026-12-19-production-implementation.md` | [Java delivery plan](docs/IMPLEMENTATION_PLAN.md) |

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
outside the tour. See the [coverage notes](docs/TECHNICAL_DESIGN.md#live-browser-journey).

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
implementations of the target layouts and of the authoring workflow.
Operations Hub is the first application. Risk & Controls is reserved for
isolation tests. The prototypes are
non-normative for behavior: where they and the design differ, the design
governs (delivery and governance plan, section 2.3).

## Guides

Working guides restate part of the controlled set for the people who use it.
They are not controlled documents; where a guide and a controlled document
differ, the controlled document governs.

- [Deployment guide](docs/USER_GUIDE.md): how an application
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
pwsh scripts/documentation/Test-LegacyBaseline.ps1         # read-only comparison, requires LEGACY_SOURCE_ROOT
node --test tests/contracts/Test-OperationsHub.mjs    # independent B3 fixture and traceability checks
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

- Functional specification: Controlled working baseline 0.27; framework and
  metadata-schema scope defined; applications are authored
- Modern web system design: Controlled working baseline 0.26; complete,
  technology-neutral logical design
- Migration master: Controlled working baseline 0.35
- Architecture decision records: Controlled working baseline 0.10
- Document control: Controlled working baseline 0.33
- Gate A passed on 21 December 2026 after [all 300 reference files matched](docs/IMPLEMENTATION_PLAN.md#a1-reference-verification)
  and the legacy technical owner approved [ADR-009](docs/controlled/annper-architecture-decisions.md#adr-009--canonical-reference-source-by-component).
- [Gate B](docs/controlled/annper-migration-master.md#gate-b--behavior-decided) passed on 21 December 2026 with approval of the [Operations Hub catalogue, scenarios and fixtures](docs/IMPLEMENTATION_PLAN.md#b3-acceptance-catalogue).
- Phase 2 is active. The [D1 foundation](docs/IMPLEMENTATION_PLAN.md#first-production-work--d1) has its project structure, web server, worker and platform database. It has no business features or business data yet.
- Gate C is open. It reviews D1 before the later packages start.
- Behavior decisions: all 38 defect dispositions, the browser-behavior
  decisions (D-017), and specialist scope (D-020, out of scope) are
  approved; see `docs/controlled/annper-architecture-decisions.md`
- Technology: Java 25 and Quarkus, with React and Unify's UI stack and design
  (D-001, D-008), approved in [ADR-012](docs/controlled/annper-architecture-decisions.md#adr-012--production-technology-and-start-of-production-code)
- Displays: desktop and laptop in the first release (D-027), approved in
  [ADR-014](docs/controlled/annper-architecture-decisions.md#adr-014--desktop-and-laptop-layout-for-the-first-release)
- Sign-in: OpenID Connect with a server-side session (D-005)
- Data stores: engine-agnostic and configurable (D-013, D-004). PostgreSQL is
  first under [ADR-013](docs/controlled/annper-architecture-decisions.md#adr-013--postgresql-as-the-first-database). Its platform-store adapter
  is built and is not yet qualified
- Transport, deployment topology, dataset encoding and infrastructure: open
  (D-002, D-003, D-007, D-014)
