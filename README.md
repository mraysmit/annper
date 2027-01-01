# annper

annper is a metadata-driven web platform. Configurators define and publish
applications in **Studio**. End users work with those applications in **Workspace**.

[Build and run](#build-and-run) · [Current status](#current-status) · [Repository map](#repository-map) · [Review evidence](#review-evidence) · [Archive](#document-archive)

## Documentation

| Start here | What it covers |
|---|---|
| [User guide](docs/USER_GUIDE.md) | Try the prototype, run the demo and follow the planned publication workflow |
| [Functional design](docs/FUNCTIONAL_DESIGN.md) | Understand user roles and the first Operations Hub workflow |
| [Technical design](docs/TECHNICAL_DESIGN.md) | Review architecture, UI boundaries and prototype browser tests |
| [Implementation plan](docs/IMPLEMENTATION_PLAN.md) | Find the delivery sequence, acceptance cases and [next step](docs/IMPLEMENTATION_PLAN.md#7-decisions-and-immediate-next-step) |

The [controlled documents](#controlled-document-set) govern requirements and approvals.
See [Contributing](CONTRIBUTING.md) for change and verification procedures.

## Repository map

| Location | Contents |
|---|---|
| [docs/](docs/) | Four [working guides](#documentation) and supporting records |
| [docs/controlled/](docs/controlled/) | Five authoritative documents in the [document register](docs/controlled/annper-document-control.md#3-document-register) |
| [docs/generated/](docs/generated/) | Requirements traceability generated from the controlled sources |
| [docs/reviews/](docs/reviews/) | Dated findings, verification records and screenshots |
| [docs/archive/](docs/archive/) | [Superseded plans and handovers](#document-archive) with links to their replacements |
| [baseline/](baseline/README.md) | Legacy source inventory and checksums |
| [prototype/](prototype/) | Offline Workspace and Studio reference pages and sample data |
| [server/](server/) | Java business logic, database adapters, shared startup, web server with API, background worker and tests |
| [ui/](ui/) | Production Workspace and Studio, with their shared client and controls |
| [spikes/modularity/](spikes/modularity/README.md) | Isolated experiment with its own build and tests |
| [spikes/qualification/](spikes/qualification/) | Isolated Java and browser trial |
| [scripts/documentation/](scripts/documentation/) | Document generation and validation |
| [tests/contracts/](tests/contracts/), [tests/fixtures/](tests/fixtures/) and [tests/browser/](tests/browser/) | Reference tests, shared fixtures and the browser runner that also drives the demo |

## Production implementation

The [D1 foundation](docs/IMPLEMENTATION_PLAN.md#first-production-work--d1)
includes the web server, background worker, PostgreSQL platform store,
the first business data adapter, the versioned API and both UI shells.
The [Operations Hub backlog](docs/IMPLEMENTATION_PLAN.md#operations-hub-backlog)
covers the planned Order register and Customer records workflows.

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

You need JDK 25, with `JAVA_HOME` set to it, Maven 3.9, Docker and Google Chrome.
Set `ANNPER_BROWSER` to the path of the Chrome executable if it is installed
outside the usual location. The tests use a temporary browser profile and start
their own PostgreSQL 19 servers in Docker and remove them afterwards. The build
downloads Node, the UI packages and the PostgreSQL image, so the first run needs a
network connection. Run these commands from the repository root.

```powershell
mvn -T 1C clean verify                                       # build and check everything
mvn -pl server/core -am test                                # run core tests without Docker or Node
mvn -pl server/adapters -am test                            # test both PostgreSQL adapters in Docker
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

Start each program in its own terminal. Both can initialise a fresh platform
database. On restart they validate the [development baseline](#development-databases).

```powershell
java -jar server/host/target/quarkus-app/quarkus-run.jar     # start the web server
java -jar server/worker/target/quarkus-app/quarkus-run.jar   # start the background worker
```

You can also supply a setting as a Java option, such as
`-Dannper.store.engine=postgresql`, or in `config/application.properties` below the
folder you start the program from. A Java option wins over an environment variable,
which wins over the file. Do not commit a file that holds a password.

The web server listens on this computer only. Open `http://localhost:8080/workspace/`
or `http://localhost:8080/studio/`. Each shell opens on an empty Applications
page. Press **Ctrl+K** to find the page or open help. **Escape** closes the
window and returns focus to the previous control. The shells contain no
sample accounts or business data.

The [browser checks](server/host/src/test/java/dev/mars/annper/acceptance/ShellChecks.java)
use Playwright and axe-core against the packaged host. Look in
`server/host/target/shells/` for screenshots at normal and 200% zoom.
The [theme test](ui/tests/theme.test.ts) also compares the palette, font and
focus ring directly with Unify when the sibling checkout is available.

The health checks are at `/api/v1/health/live`, `/api/v1/health/ready`, which
includes the database, and `/api/v1/health/well`, which shows whether a worker is
running. Each response has an `X-Correlation-ID` header, and the log lines for that request
carry the same ID.

### Development databases

Edit the [platform baseline](server/adapters/src/main/resources/db/platform/V1__platform_store.sql)
directly during development. Keep one V1 per database. Flyway creates
the tables on first startup and validates the baseline on restart.
After editing V1, use a fresh disposable platform database for both
programs and run a clean build. This also applies to databases created
with the former V1–V5 scripts. An old checksum stops startup safely.
Startup never resets existing data. The [cleanup script](server/adapters/src/main/resources/db/platform-undo/U1__platform_store.sql)
is for empty test databases only.

For the local container above, you can create another database without
removing the old one. Run the first command once and set the URL in
both terminals before starting the programs.

```powershell
docker exec annper-platform createdb -U $env:ANNPER_STORE_USERNAME annper_dev
$env:ANNPER_STORE_URL = "jdbc:postgresql://localhost:5433/annper_dev"
```

Keep any database whose contents you need. When taking a backup, use
`pg_dump --exclude-table-data=public.web_session` to exclude session
rows. Restoring them could revive a revoked session.

The business provider uses a separate database and credentials. Its
[receipt migration](server/adapters/src/main/resources/db/business/V1__provider_receipts.sql)
belongs only in the business database. The host and worker currently migrate
only the platform store. The [provider tests](server/adapters/src/test/java/dev/mars/annper/adapter/provider/postgres/PostgresProviderTest.java)
create disposable tables. The [Operations Hub checks](server/adapters/src/test/java/dev/mars/annper/adapter/provider/postgres/OperationsHubTest.java)
exercise the [approved connection policy](docs/controlled/annper-architecture-decisions.md#adr-022--operations-hub-connection-policy)
with separate editor and reader accounts. The fixture is for tests only.

### Browser sign-in

Sign-in is off by default. The application shells and scalar validation endpoint
remain public. Enable the trusted identity provider to use Studio or Workspace.
No application users, credentials or business records are installed at startup.

After login, `GET /api/v1/session` reads the current Operations Hub publication
and returns the verified subject, locale, definition digest, revision and
allowed display options. The shared client calls it through `getSession()`.
Only the integration test creates sample publications. A new store has none.
The host returns 401 without a valid session, 403 without an accessible
publication and 503 when it cannot validate the published definition.
Display options do not authorize commands or data access.

The [packaged test](server/host/src/test/java/dev/mars/annper/acceptance/BrowserSignInIT.java)
uses a loopback provider, two hosts and disposable PostgreSQL. It relays
Secure cookies explicitly. A deployment needs one trusted HTTPS origin,
an identity provider registered for that origin's `/auth/login` callback,
and the following settings on every host.

| Environment setting | Purpose |
|---|---|
| `QUARKUS_OIDC_TENANT_ENABLED` | Set to `true` only with the rest of this configuration in place. |
| `QUARKUS_OIDC_AUTH_SERVER_URL`, `QUARKUS_OIDC_CLIENT_ID` | Trusted issuer with discovery and the registered confidential client. |
| `QUARKUS_OIDC_CREDENTIALS_SECRET`, `QUARKUS_OIDC_TOKEN_STATE_MANAGER_ENCRYPTION_SECRET` | Separate shared secrets supplied by the deployment secret store. Keep them outside source and logs. |
| `ANNPER_SESSION_ORIGIN` | Exact public HTTPS origin without a trailing slash. Only accept that host at the trusted ingress. |
| `ANNPER_SESSION_IDLE`, `ANNPER_SESSION_ABSOLUTE` | Positive ISO 8601 durations within the security owner's limits. The idle lifetime cannot exceed the absolute lifetime. No deployment defaults are assumed. |
| `ANNPER_ADMINISTRATORS` | Comma-separated OIDC subject IDs of at least two independent bootstrap administrators. Without this setting Studio administration is unavailable. |
| `ANNPER_BUSINESS_URL` | Separate PostgreSQL JDBC URL for both processes. Keep credentials outside the URL. |
| `ANNPER_BUSINESS_EDITOR`, `ANNPER_BUSINESS_EU`, `ANNPER_BUSINESS_UK` | Host only. Supply passwords for `eu_editor`, `eu_reader` and `uk_reader` from the secret store. |
| `ANNPER_BUSINESS_RECEIPT` | Worker only. Supply the password for `ops_worker`, which can read receipt evidence. |

For remote PostgreSQL connections use a verified server name and
`?sslmode=verify-full` on both the platform and business URLs. Append
`&sslrootcert=/path/to/ca.crt` for a private CA. Only explicit loopback
addresses and `localhost` may omit TLS for development. Provision the
[restricted roles](server/adapters/src/test/resources/provider/operations_hub.sql)
on disposable databases before starting either process. Both check effective
grants at startup and reject credentials belonging to the other process.

Navigate to `GET /auth/login` to start the [Quarkus authorization code flow](https://quarkus.io/guides/security-oidc-code-flow-authentication/).
The host requires PKCE and a nonce. A successful sign-in redirects to
`/workspace/`. The browser receives an opaque HttpOnly, Secure, SameSite=Lax
session cookie. PostgreSQL stores the handle digest and encrypted ID token.
The host checks both deadlines on each protected request. Provider token
expiry can end the session earlier. Expired rows are removed at sign-in.
Polling, focus changes and notifications from another tab leave the idle
deadline unchanged. A foreground key, pointer or wheel action marks the
next same-origin request within 30 seconds as user activity. Only a valid
session bound to its owner can renew, up to its absolute deadline.

The host limits request bodies to 4 MiB. Scalar validation retains its
16 KiB limit. Each host allows 120 requests per second per socket peer,
a burst of 256 and 64 simultaneous requests. Configure these with
`annper.requests.per-second`, `annper.requests.burst` and
`annper.requests.concurrency`. A rejected request receives HTTP 429 and
`Retry-After`. Clients sharing a reverse proxy share its budget. Check
capacity and per-client limits at ingress before deployment. Check the
final HTTPS responses for HSTS, the same-origin script policy and framing
protection. Ant Design requires inline styles.

Send a same-origin `POST /auth/logout` with the session cookie, matching
`Origin`, a same-origin `Referer` and `X-Annper-CSRF: logout`. This ends the local session across
hosts. The [shared sign-out client](ui/client/signOut.ts) sends only the
origin as referrer for this request because both shells normally suppress
it. The Sign out button also requests provider logout. Register
`/workspace/` on the same HTTPS origin as a post-logout redirect. If the
provider advertises an end-session endpoint, the browser visits it for
confirmation. Without one, only the local session ends. A Studio security
administrator can end all local sessions for a subject from Sessions.

The [Keycloak integration test](server/host/src/test/java/dev/mars/annper/acceptance/KeycloakIT.java)
runs during Maven verification. Docker needs the pinned Keycloak 26.8.2
image from Quay. The test creates a temporary realm, a disposable PostgreSQL
store and a fresh Chrome profile. It uses HTTPS for the host with a one-day
certificate trusted by that profile only. The test realm uses HTTP on a
loopback port. Deployment-specific issuer, TLS and proxy checks remain open.

The [publication checks](server/host/src/test/java/dev/mars/annper/api/PublicationChecks.java)
compile and publish the test definition before login. Business authorization
uses the verified token's `region` claim and the active roles in the current
publication. A missing or unsupported region prevents a business request.
The browser cannot supply or change this scope. The server checks the
catalogue's read roles and the user's effective screen options for every
query. A Sales-only member receives no selectors. Orders and Customer
products can use customer IDs, names and active flags without receiving
customer records. Workspace loads selectors when the tab opens.
The [Operations Hub guide](docs/reviews/2026-12-27-operations.md)
describes grants, publication, business requests and the executable browser journey.

### Background work and coverage

For Operations Hub, supply the same business database URL, catalogue flags
and bootstrap administrator IDs to the worker and host. Give the worker
only the receipt credential for business access. It checks evidence and
recompiles scheduled publications against the current catalogue, permissions
and independent reviews. It needs no browser or OIDC client credentials.
Without business settings it records
its heartbeat only. Use the [worker and coverage review](docs/reviews/2026-12-28-worker.md)
for scheduling, retry limits, evidence and outstanding checks.

Run `mvn clean verify -Pcoverage` from the repository root. Keep the
generated HTML reports private. Open `ui/target/coverage/index.html`
for React and client tests and `server/host/target/site/jacoco/index.html`
for the Java host and its API package. The coverage profile collects data
from the actual host processes before the tests stop them.

### Rehearse deployment and rollback

The development check covers startup, restart, rejection of an invalid
configuration and restoration of a PostgreSQL snapshot. Supply a second
verified build to exercise software rollback on the unchanged V1 schema.
The check uses disposable services and leaves the developer's databases alone.

Run the [release check](scripts/release/Test-Release.ps1) in PowerShell 7.4 or
later on Windows with Maven 3.9.11, JDK 25, Git, tar and Docker Compose v2
or newer. Use Linux containers.
The release check pins Chrome 159.0.8154.113. Set `ANNPER_BROWSER` to that
test executable if your normal browser has a different version.

```powershell
./scripts/release/Test-Release.ps1
```

The script copies the root POM, `server/` and `ui/` into a new directory. It
includes uncommitted source files listed by Git. Check `git status` before
running it. It never checks out a different revision in your working tree.
It packages the candidate in a digest-pinned Maven image and checks
that a second clean build of the candidate produces
identical files. The Windows runner runs the full Maven suite, including the browser
and PostgreSQL tests, against the candidate packages from that image.

The runner also checks the [first-slice versions](scripts/release/contracts.json)
against the OpenAPI baseline, Operations Hub fixture and acceptance references.
The pinned Node runtime writes the test results to `contracts.log`. The runner
records the versions and review file hashes in `inputs.json`. Review files stay
outside the distribution archive.

The [Compose environment](scripts/release/compose.yaml) has two PostgreSQL
servers with different credentials. Only the HTTP port is published, on
loopback. The host and worker can reach the platform store. A separate
installer runs the candidate's business migrations using Flyway. No
business credentials go to the host or worker at this stage.

The check starts the candidate and then starts the identical second
build against the same databases. It stops both programs, tries a host
with an unsupported database engine and requires it to exit before
listening. It then restores the candidate and the original configuration.
Each successful start must serve both UI pages, expose the expected API,
pass all three health checks and register a fresh worker. The rehearsal
also verifies every packaged file, a pending operation with its receipt,
a saved filter and a message acknowledgement. The last step restores a
platform snapshot into a new database and repeats these checks against
that copy. The original business receipts remain on the other server.
Compose removes the temporary services and volumes at the end.

Look in the printed `artifacts/d1-…/` directory for source archives,
both builds, checksums, logs, test reports
under `source/` and a deployment record in JSON Lines format. Keep this
directory private. To repeat the deployment with the same verified files,
replace the path below with the printed directory.

```powershell
./scripts/release/Test-Deployment.ps1 -Run 'artifacts/d1-<run>'
```

For software rollback, add `-PreviousRun 'artifacts/d1-<older-run>'` to
either command. Use only a trusted local rehearsal. The script checks both
manifests, requires the previous API version to be lower, and compares the
Java image, PostgreSQL image and SQL resources inside both pairs of
packages. It starts the older pair and returns to the candidate on the
same data before testing snapshot recovery. This procedure does not
support downgrading a schema.

In the deployment JSON Lines file, `healthyMs` measures elapsed time from
the start of package verification through the health checks.
The `configurationRollback` record measures shutdown, rejection, restart
and the final data checks. The `snapshotRecovery` record measures from
shutdown to verified service on the restored copy. Its `snapshotAgeMs`
includes the dump. A single fresh snapshot cannot establish a continuous
backup interval. If startup fails, inspect the private project log
and the rejected host log for the setting name. Compare the manifest
before restoring the last verified package and configuration. If receipts
disagree, preserve both databases and investigate by operation ID.
Do not resend a change with an unresolved outcome.

### Measure the Operations Hub change profile

Run the [profile](scripts/release/Test-ChangeProfile.ps1) on its own after
the release check. It uses the verified candidate and fresh disposable
databases. The browser signs in to a temporary Keycloak realm.

```powershell
./scripts/release/Test-ChangeProfile.ps1 -Run 'artifacts/d1-<run>'
```

Fifty test editors sign in with independent sessions. After one
warm-up round, each of ten rounds starts 40 single-order reads and ten
100-row updates together. Writers rotate between sessions and use disjoint
rows. The nearest-rank p95 includes HTTPS transport and the full response.
It must be at most two seconds. The test also checks that p99 for reads
stays within five seconds. After the mixed workload, the same candidate
runs one warm-up and 20 measured pairs of 100 inserts and 100 logical
deletes. The harness checks generated IDs, versions and receipts outside
each timed interval. The insert and delete measurements use a single editor.

The test checks response versions, correlation IDs, platform outcomes,
receipts and the final business rows. It also delays the last update of
one more transaction beyond the database timeout. The operation must fail
with no receipt and no partial changes. Keep the private `profile-*.json`
and log together. The JSON identifies the candidate and the test sources.
Round zero is excluded from the percentiles. The HTTPS health and database
round trips include server processing time.

Use `./scripts/release/Test-ChangeProfile.ps1 -Run 'artifacts/d1-<run>' -Reads`
for the large selection. It traverses 10,000 authorized orders and
excludes a UK record inside the key range. Each of the 200 pages has
three measurements. The first loads from PostgreSQL, the second returns
the same data from the host cache and the third verifies the ETag over
HTTPS. The report separates latency per page from the sum of the page
times. The measurements use the real order fields and do not establish
performance for a 100-column screen.

### Test cleanup after failed changes

Use the same verified run for the separate [cleanup profile](server/host/src/test/java/dev/mars/annper/acceptance/CleanupProfile.java).

```powershell
./scripts/release/Test-ChangeProfile.ps1 -Run 'artifacts/d1-<run>' -Cleanup
```

The test signs in as a disposable editor. Every request updates two
orders in one transaction. A PostgreSQL trigger interrupts the second
update by cancelling its own query, exceeding a statement timeout or
raising a constraint error. The test checks the recorded outcomes, the
original row versions and values, and the absence of business receipts.
It measures 1,000 failures after 12 warm-up requests.

Read the `snapshots` array in the private profile JSON. Each sample counts
connections to both databases, files under the host's temporary directory,
PostgreSQL temporary files and OS handles for the host process. Compare
the first and last three samples. The test allows four additional handles
between the two medians for transient OS activity. Database connections
and temporary files must return to their starting counts at every sample.

### Check release dependencies and secrets

Refresh the two Trivy databases, then run the [offline check](scripts/release/Test-ReleaseSecurity.ps1)
against a completed rehearsal. Use the run directory printed by the release script.

```powershell
docker run --rm --volume annper-d1-trivy:/root/.cache/trivy aquasec/trivy:0.72.0 fs --download-db-only
docker run --rm --volume annper-d1-trivy:/root/.cache/trivy aquasec/trivy:0.72.0 fs --download-java-db-only
./scripts/release/Test-ReleaseSecurity.ps1 -Run 'artifacts/d1-<run>'
```

The check verifies the archived source and candidate files, scans the UI lock
including development dependencies and checks both packaged Java applications.
It scans source, current release scripts and rehearsal logs for secrets. It fails
on high or critical matches, secret detections or missing evidence. Keep the
reports under the run's `security-…` directory private.

### API contract

With the web host running, request the [OpenAPI 3.1 document](server/host/src/main/openapi/openapi.json)
as JSON. API 1.2.0 adds Studio commands, layouts, scoped reads and changes
to the [session API](docs/reviews/2026-12-27-published-access.md).
API 1.3.0 adds [recent operations and status checks](docs/reviews/2026-12-27-operations.md#recover-a-save)
for the signed-in user. The 1.4.0 candidate adds delivery status and Studio
scheduling. API 1.5.0 adds saved order filters and message acknowledgements
for development in Operations Hub. The 1.6.0 development candidate adds
an audited support search for saved operations. API 1.7.0 adds an isolated
draft preview and the worker's delivery status to support diagnostics.
The 1.8.0 development candidate adds a product selector to inventory
reads and batches for the [optional stock catalogue](#inventory-by-product).
The 1.9.0 development candidate adds `lookup=true` to row requests and
exposes the proposal reason and `grantId` to administrators. Approve,
reject and revoke must echo the current grant ID. A missing or superseded
ID returns HTTP 409.

The 1.10.0 development candidate adds user impact in Studio, application
withdrawal and conditional reads. Order and customer pages contain up
to 50 rows. For row and layout requests, `If-None-Match` may return
HTTP 304 only after the server confirms the current session, publication
and permitted projection. Use `refresh=true` to request a fresh response.
The client keeps at most 32 responses in memory per window and always
contacts the server before reuse. Sign-out and permission loss clear
those responses. Deploy the matching host, worker and UI together.
Release approval for the candidate versions under ADR-023 remains open.
The validation endpoint checks wire types without
reading or saving business data.

```powershell
$api = 'http://localhost:8080/api/v1'
Invoke-RestMethod "$api/openapi" -Headers @{Accept='application/json'}
Invoke-RestMethod "$api/values/validate" -Method Post -ContentType 'application/json' -Body '{"decimal":"1250.5000","integer":"9007199254740993","date":"2024-02-29","flag":false,"text":null}'
```

Send exact decimals and signed 64-bit integers as strings. Use calendar dates
in `YYYY-MM-DD` format and UTC timestamps ending in `Z`. The response preserves
explicit nulls and omitted properties. Validation errors use `application/problem+json`
and include the same correlation ID as the response header.

The [shared client](ui/client/index.ts) uses types generated during the UI build.
Run `mvn -T 1C clean verify` to compare the live API, build output and client
baseline. See [contract changes](CONTRIBUTING.md#api-contract-changes) for the review process.

### Edit a screen in Studio

Open **Application → Screens** and select an order or customer screen.
The centre pane lists field types, lookup sources and required fields.
Choose a field to focus its label in the property editor. At 1100 CSS
pixels or less, switch between **List**, **Layout** and **Edit**. With
preview enabled for a draft, the centre tab is labelled **Preview**.
Returning to **List** focuses the selected screen.

**Undo** and **Redo** operate on up to 30 local edits in the current draft.
Changing an earlier edit clears the redo history. Saving a new revision
or losing the authoring grant clears local history. Use **Save draft** or
Ctrl+S to review the change and enter a reason. Saving does not publish.

### Preview a saved Operations Hub draft

Preview is off by default. On a development host only, add
`-Dannper.studio.preview=true` before `-jar` when starting the host.
Sign in as a configurator, save the draft, select the order or customer
screen in the list and choose **Preview screen**.
Select **Reader** or **Editor** to see the fields and display options
for that role. Run the preview again after switching roles.

The preview uses two synthetic EU orders, one synthetic EU customer or
one sample warehouse when the inventory catalogue is enabled.
The reader projection excludes credit limits. Display options are text
and cannot invoke commands. Preview has no provider credentials and
executes no business query. Each successful request records the actor,
generation, digest, screen and role in Studio audit history. An edit
clears the sample. Refresh Studio if another author saved a new draft.

### Withdraw and restore Operations Hub

As a configurator, open **Studio → Versions** and choose **Withdraw** on
the active version. Check the environment, application, version and
digest. Enter the reason and confirm. A change to the draft, schedule or
publication while the dialog is open invalidates the confirmation.

Withdrawal cancels any queued activation. It preserves the current draft
or creates one from the withdrawn version. New business reads and writes
stop. Users can still see their own save outcomes in **Recent operations**.
Verify the draft contents before restoring access. The saved draft may
include edits beyond the version just withdrawn. Obtain fresh layout,
connection and security reviews, then publish and verify the version in
a separate Workspace session. Earlier committed business changes remain
in place.

### Find a save in Studio

If Workspace cannot confirm a save, copy its **Correlation ID**. Use
**Check status** or **Recent operations** to confirm the outcome before
retrying. Keep the request key private.

With an approved Support operator grant, open **Studio → Audit → Find a save**.
Enter the correlation ID and choose **Search**. The lookup is recorded
even when it finds nothing. The server checks the grant on every search
and withholds results if it cannot record the audit event.

Compare the dataset, acceptance time and pseudonymous user reference.
Multiple saves can share a correlation ID. The search returns the latest
20 matches. Duration measures the interval from acceptance to the last
recorded settlement. An unresolved change may have no duration yet.
A missing match does not prove rollback. For an unknown outcome, keep
the operation ID for receipt reconciliation. The search cannot retry a
change or show its business values.

### Escalate an unconfirmed save or missing refresh

For the development environment, **Support** owns the case until the
database and operations owners confirm the outcome. Ask for the reference,
dataset and approximate UTC time. Record the operation ID if available.
Keep customer data, cookies, request keys and raw payloads out of the case.
Never replay a save to find out whether it committed.

1. Compare **Recent operations** with **Find a save**. If the browser has
   only the operation ID, have Operations locate the original correlation ID
   in the worker log or platform operation record. Use both IDs to distinguish
   repeated references. Escalate a missing or ambiguous match to Operations.
2. **Operations** checks the worker's business configuration, claim count,
   next check time and matching log entries. A heartbeat alone does not prove
   receipt checks are running. The worker polls every two seconds and backs
   off from five seconds. After eight claims without delivery it stops
   claiming that save. Escalate immediately if Workspace shows **Contact
   support** or Studio shows **Needs review**. Also escalate conflicting
   evidence, a stalled worker or a provider outage. Check for a final claim
   still in flight before concluding that delivery has stopped.
   The worker logs `RECEIPT_ATTENTION` for unresolved proof or settlement
   and `REFRESH_ATTENTION` for delivery failure after verification.
   Investigate `CHECK_STATE_UNAVAILABLE` as a platform outage. Each entry
   carries the operation and correlation IDs.
3. For **unconfirmed outcomes**, the **database owner** checks the original
   operation against the business receipt and changed rows using the
   [provider's evidence checks](server/adapters/src/main/java/dev/mars/annper/adapter/provider/postgres/PostgresProvider.java).
   Verify identity, digest, expected row count, contiguous positions and
   positive row IDs and versions in place. Missing or incomplete evidence
   leaves the case open, including when the platform reports a commit.
4. For **pending refresh**, **Operations** verifies the receipt first,
   then checks the platform event for that operation. Restore worker and
   database availability. Allow remaining automatic checks to finish.
   If attempts are exhausted, refer the case to the platform owner for
   controlled recovery. Do not reset counters, manufacture an event or
   resubmit the business change.
5. Close a committed case only when the verified receipt, settled platform
   outcome and delivery event agree. An event records invalidation, not
   confirmation that a particular browser reloaded. For a definitive failure,
   conflict or rejection, confirm the terminal outcome and absence of
   contradictory evidence. Record the owner, decision, evidence references
   and UTC resolution time.

Retain the operation, duplicate protection, receipt, event and audit evidence
for the lifetime of the development store. Never expire an unresolved case
or tear down a store with an open investigation. The production retention
window and recovery authority still require an operations decision.

### Operations Hub in Workspace

Use **Filter** on the order register, set the criteria and choose **Apply**.
**Save applied filters** makes that view your starting point next time.
**Clear** affects the open view. **Reset saved filters** removes the saved
default and keeps the open view. If another window changed your default,
choose **Check saved filters** before deciding whether to save again.
Workspace leaves your current criteria in place during this check.

Use **Detach** to open a separate view. **Reattach** restores navigation in
that window, even if you closed the original. Each window reads its own
authorized records. Use **Messages** to review notices. Closing a notice
leaves it in the inbox until you acknowledge it or it expires.

Press Enter on a lookup field to search and Escape to return. **Skip to rows**
focuses the first displayed order. In Studio, Ctrl+S or Command+S opens
the draft confirmation.

The development tables are part of the existing V1 platform baseline.
Use a fresh disposable platform database for this build. There is no
upgrade script for databases initialized from an older V1.

### Inventory by product

For a disposable development environment, install
[inventory.sql](server/adapters/src/test/resources/provider/inventory.sql)
on the **business** database after the
[Operations Hub fixture](server/adapters/src/test/resources/provider/operations_hub.sql).
Set `ANNPER_INVENTORY=true` on both host and worker before creating the
first Studio draft on a fresh platform database. Publish through the
usual review process. This selects `ops-inventory.1`. Keep the setting
consistent for the life of that environment. Leaving it unset retains
the two-screen `ops-b3.1` catalogue. There is no Flyway change.

Choose **Inventory by product** in Workspace and select a product.
Editors can change **Available** for up to 100 warehouses in one save.
**On hand** includes the reserved quantity. **Reorder** appears at or
below the reorder point. If a row changed elsewhere, the whole save
rolls back. Compare the current and proposed values, then choose
**Use current stock** or **Keep proposed changes**. The latter requires
another explicit **Save**. If a reply is lost, use **Check status**.

### Regional hierarchy, Customer products and Sales performance

To exercise all six screens on a fresh disposable store, install
[extended.sql](server/adapters/src/test/resources/provider/extended.sql)
after the Operations Hub and inventory fixtures on the business database.
Use `ANNPER_EXTENDED=true` on both host and worker before creating the
first draft. This selects `ops-extended.1` and includes Inventory by
product. Publish the draft through Studio. Keep this catalogue separate
from existing publications.

- **Regional hierarchy** shows the signed-in region. Expand a branch
  and select a node for its details. Refresh keeps the selection and
  collapsed branches when their nodes still exist.
- **Customer products** shows products for one active customer. Check
  or clear **Assigned**, then choose **Save**. The editor must have
  Save and the applicable Add or Remove permission for each change.
  A stale version rolls back every link in that save. Discard the draft
  to reload the current assignments before trying again.
- **Sales performance** shows monthly actual and target amounts.
  The Period selector limits the view to the last three or six months
  or the year to date.

The stock-only and default catalogues remain available without the
extended fixture. No new Flyway migration is required.

## Current status

- Functional specification: Controlled working baseline 0.27; framework and
  metadata-schema scope defined; applications are authored
- Modern web system design: Controlled working baseline 0.28; complete,
  technology-neutral logical design
- Migration master: Controlled working baseline 0.46
- Architecture decision records: Controlled working baseline 0.15
- Document control: Controlled working baseline 0.44
- Gate A passed on 21 December 2026 after [all 300 reference files matched](docs/IMPLEMENTATION_PLAN.md#a1-reference-verification)
  and the legacy technical owner approved [ADR-009](docs/controlled/annper-architecture-decisions.md#adr-009--canonical-reference-source-by-component).
- [Gate B](docs/controlled/annper-migration-master.md#gate-b--behavior-decided) passed on 21 December 2026 with approval of the [Operations Hub catalogue, scenarios and fixtures](docs/IMPLEMENTATION_PLAN.md#b3-acceptance-catalogue).
- Phase 3 is active. [Operations Hub](docs/reviews/2026-12-27-operations.md) now includes Studio publication and the secured Orders and Customers screens. Production deployment remains separate.
- [PostgreSQL 19.0 is qualified for D1](docs/reviews/2026-12-26-gate-c.md#platform-v2). The Operations Hub connection policy is approved and tested on disposable databases. Production deployment remains open.
- [Gate C passed on 27 December 2026](docs/reviews/2026-12-27-gate-c.md). The suite update cleared all five outstanding UI matches. Release and rollback passed. [ADR-023](docs/controlled/annper-architecture-decisions.md#adr-023--first-slice-contracts-and-boundaries) approves the contract versions and boundaries.
- Behavior decisions: all 38 defect dispositions, the browser-behavior
  decisions (D-017), and specialist scope (D-020, out of scope) are
  approved; see `docs/controlled/annper-architecture-decisions.md`
- Technology: Java 25 and Quarkus, with React and Unify's UI stack and design
  (D-001, D-008), approved in [ADR-012](docs/controlled/annper-architecture-decisions.md#adr-012--production-technology-and-start-of-production-code)
- Displays: desktop and laptop in the first release (D-027), approved in
  [ADR-014](docs/controlled/annper-architecture-decisions.md#adr-014--desktop-and-laptop-layout-for-the-first-release)
- Sign-in: OpenID Connect with a server-side session (D-005)
- Data stores: engine-agnostic and configurable (D-013, D-004). PostgreSQL is
  first under [ADR-013](docs/controlled/annper-architecture-decisions.md#adr-013--postgresql-as-the-first-database). Both adapters are qualified for the D1 rehearsal.
- [First-slice decisions](docs/controlled/annper-architecture-decisions.md#adr-015--service-transport) approved on 24 December 2026 include same-origin HTTPS with polling, typed JSON, separate host and worker, isolated databases, PostgreSQL jobs, approval per changed area and online-only operation.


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

## Live automatic demo

On Windows, run [Start-Annper-Demo.cmd](Start-Annper-Demo.cmd) with Node.js 22
or newer and Chrome or Edge installed. The [demo guide](docs/USER_GUIDE.md#live-automatic-demo)
lists all ten topics, keyboard shortcuts and playback controls.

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
  approval, publication, rollback, retirement, and audit configuration workflows, plus
  the separate Studio roles and Studio users that govern the tool itself.

Both prototypes run locally without a server. Workspace loads `workspace-sample.js`.
Studio loads `studio-metadata.js` and `studio-fixtures.js`. Keep the pages,
[configuration](prototype/config/) and [validation script](prototype/workspace-validation.js)
together and read-only. Operations Hub is the first application. Risk & Controls
is reserved for isolation tests.

The prototypes illustrate workflows. Production screens follow Unify and the
[approved desktop and laptop scope](docs/controlled/annper-architecture-decisions.md#adr-014--desktop-and-laptop-layout-for-the-first-release).

## Review evidence

These dated records document the versions tested. Production acceptance requires
evidence for the applicable requirements and [delivery gates](docs/controlled/annper-migration-master.md).

| Review | Evidence and scope |
|---|---|
| [1 January 2027 · Operations Hub acceptance](docs/reviews/2027-01-01-operations-hub-acceptance.md) | API 1.10.0 evidence for the 14 cases, withdrawal, conditional reads, recovery and outstanding owner checks. |
| [1 January 2027 · API 1.9.0 rehearsal](docs/reviews/2027-01-01-api-1.9.0-rehearsal.md) | Repeat builds, verified database TLS, configuration rollback, 50-editor performance, cleanup after failed changes and offline release checks. |
| [28–29 December · Worker and test coverage](docs/reviews/2026-12-28-worker.md) | Save recovery, scheduled publication, UI and API coverage, and signed-in accessibility checks. |
| [27 December · Operations Hub](docs/reviews/2026-12-27-operations.md) | Studio publication, Workspace queries, changes and recovery after interrupted saves. |
| [27 December · Sessions and access drafts](docs/reviews/2026-12-27-sessions.md) | Two-host sign-in, logout and session storage checks, draft parsing and limits of the local provider. |
| [27 December · Published access](docs/reviews/2026-12-27-published-access.md) | Operations Hub session API, provider checks, permission changes and rollback across hosts. |
| [27 December · Operations Hub readiness](docs/reviews/2026-12-27-gate-c.md) | Coordinated suite upgrade, first-slice contracts and the eight design checks for Gate C. |
| [26 December · Gate C follow-up](docs/reviews/2026-12-26-gate-c.md) | Dependency fixes and upgrade trial, Operations Hub key checks and proposed slice contracts. |
| [24 December · Gate C review](docs/reviews/2026-12-24-gate-c.md) | Architecture decisions, PostgreSQL scope, dependency findings and all eight readiness criteria. |
| [24 December · Deployment and rollback](docs/reviews/2026-12-24-deployment.md) | Repeat-build hashes, PostgreSQL isolation, health checks and software rollback. |
| [23 December · Order validation](docs/reviews/2026-12-23-qualification/order-validation.md) | Java and browser trial using synthetic data before Gate C. |
| [20 December · UI modularity](docs/reviews/2026-12-20-modularity/ui-modularity.md) | [Baseline](docs/reviews/2026-12-20-modularity/baseline.md), [test entry points](docs/reviews/2026-12-20-modularity/test-bridge.md) and [experiment results](docs/reviews/2026-12-20-modularity/spike.md). Follow the [UI acceptance register](docs/IMPLEMENTATION_PLAN.md#ui-acceptance-register) for production work. |
| [19 December · Usability](docs/reviews/2026-12-19-usability/index.html) | Prototype findings, [accessibility walkthrough](docs/reviews/2026-12-19-usability/index.html#assistive) and [regression coverage](docs/TECHNICAL_DESIGN.md#12-usability-remediation--19-december-2026). |

## Reference source

Set `LEGACY_SOURCE_ROOT` to the root of the read-only reference source tree.
For repeated checks on one machine, put the absolute path to the GDFramework
directory on one line in `legacy-source.user` at the repository root. Git
ignores this local file. The two read-only checks use it when no parameter
or environment setting supplies the path. The generator still requires an
explicit source root to regenerate the baseline.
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

## Document archive

Use the current reference for implementation. The archive date records when
a document was superseded.

| Archived | Historical document | Current reference |
|---|---|---|
| 23 Dec 2026 | [Phase 2 engineering handover](docs/archive/2026-12-23/HANDOVER-2026-12-21-230135+0800.md) | [Next step](docs/IMPLEMENTATION_PLAN.md#7-decisions-and-immediate-next-step) and [decision register](docs/controlled/annper-migration-master.md#7-decision-register) |
| 21 Dec 2026 | [Java, API and UI plan](docs/archive/2026-12-21/PLAN-2026-12-21-java-server-api-ui.md) | [Architecture and build boundaries](docs/IMPLEMENTATION_PLAN.md#1-architecture-and-build-boundaries) |
| 21 Dec 2026 | [First production slice](docs/archive/2026-12-21/PLAN-2026-12-19-first-production-slice.md) | [Operations Hub backlog](docs/IMPLEMENTATION_PLAN.md#operations-hub-backlog) |
| 21 Dec 2026 | [UI modularity design](docs/archive/2026-12-21/DESIGN-2026-12-20-ui-modularity.md) | [Component boundaries](docs/TECHNICAL_DESIGN.md#component-boundaries) |
| 21 Dec 2026 | [UI modularity tasks](docs/archive/2026-12-21/TASKS-2026-12-20-ui-modularity.md) | [UI acceptance register](docs/IMPLEMENTATION_PLAN.md#ui-acceptance-register) |
| 21 Dec 2026 | [Browser test design](docs/archive/2026-12-21/TEST-DESIGN-2026-12-13-browser-tests.md) | [Browser verification](docs/TECHNICAL_DESIGN.md#browser-verification) |
| 21 Dec 2026 | [Deployment guide](docs/archive/2026-12-21/annper-deployment-guide.md) | [Application deployment](docs/USER_GUIDE.md#application-deployment) |

### Earlier versions in Git

The original web design is available with `git show 3feff8a:docs/MODERN_WEB_SYSTEM_DESIGN.md`.
The early plans are in `bb1991a`. To read an entry from the table below, use
`git show 422dff7:docs/handover/HANDOVER-2026-11-24.md` with the corresponding path.

| Archived path at `422dff7` | Current reference |
|---|---|
| `docs/handover/HANDOVER-2026-11-24.md` | [Current status](#current-status) and [migration master](docs/controlled/annper-migration-master.md) |
| `docs/plans/PLAN-2026-12-13-prototype-configuration.md` | [Prototype configuration](prototype/config/) |
| `docs/tasks/TASKS-2026-12-13-browser-tests.md` | [Browser test design and outstanding checks](docs/TECHNICAL_DESIGN.md#browser-verification) |
| `docs/plans/PLAN-2026-12-19-production-implementation.md` | [Java delivery plan](docs/IMPLEMENTATION_PLAN.md) |
