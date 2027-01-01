# Operations Hub acceptance evidence

1 January 2027 · API 1.10.0 development candidate · Gate D open

The first application covers Order register and Customer records. The
[approved scope and 14 cases](../IMPLEMENTATION_PLAN.md#operations-hub-backlog)
define what to demonstrate. This record links each case to executable
checks. The [migration master](../controlled/annper-migration-master.md#gate-d--vertical-slice-proven)
defines acceptance. No release, production change or gate decision is recorded here.

## Build identity

The [release runner](../../scripts/release/Test-Release.ps1) captured the
working tree based on `1dbad6274071d9786ac8c8ceb7276d0f5cf9d3cc` before
the individual commits. All 205 archived build inputs matched the
workspace byte for byte. Two clean Linux builds produced identical
manifests across 181 host files and 90 worker files. Each builder ran
122 UI tests. Only the comparison with the external Unify stylesheet
was skipped there. The Windows UI run included that comparison and
passed all 123 tests. V8 measured 97.12% line coverage and 88.21%
branch coverage.

| SHA-256 input | Digest |
|---|---|
| Source archive | `9e115587031c67f13eff6122d106ddb74cab0110143aa69dea501c505c227df4` |
| Both distribution manifests | `ecc6ac8b338f6b34a53b0dfac107c47b39ada9c9015686af3b07e8b8be1bc190` |

The [rehearsal procedure](../../README.md#rehearse-deployment-and-rollback)
explains how to reproduce the checks. Keep logs, screenshots, test
reports and per-request evidence private under `artifacts/d1-3be8e3ba41a5/`.
The browser evidence uses disposable Keycloak realms and PostgreSQL 19.0.
The [previous rehearsal](2027-01-01-api-1.9.0-rehearsal.md) identifies
the earlier package for software rollback.

The release runner checked every Java test report against the candidate
path. All 26 suites passed with Chrome 159.0.8154.113, JDK 25 and Maven
3.9.11. The corrected run included the direct Node client and the
packaged browser shells.

| Release verification | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Java unit and integration tests | 204 | 0 | 0 |
| UI tests with the external theme reference | 123 | 0 | 0 |
| Operations Hub contract checks | 10 | 0 | 0 |

## Coverage and limits

A separate local JaCoCo run used the same Java sources with fresh execution
data and the prebuilt UI. It exercised 202 Java tests. Setting
`skip.npm=true` disables two WebServerIT browser tests in that run.
The Node check in the first release run caught a missing TypeScript
extension in the session client's import. Adding the extension and
enabling it for type checking fixed direct Node execution without
changing the distribution manifest. All 32 WebServerIT tests then passed
in a separate JUnit run, including the two browser checks. The following
numbers measure executed code, not approval of individual requirements.

| Scope | Covered lines | Covered branches |
|---|---:|---:|
| Workspace, Studio, components and client | 1,217 / 1,253 (97.12%) | 1,415 / 1,604 (88.21%) |
| Server API package | 734 / 763 (96.20%) | 655 / 746 (87.80%) |
| Host module including the API | 811 / 844 (96.09%) | 691 / 802 (86.16%) |

The API report leaves some failure paths unexercised, including propagation
of a shared read failure and the HTTP handling of a failed Studio recheck.
The PostgreSQL suite tests removal of reviews and schedules after failure
at the store boundary. Copies of the JaCoCo XML and CSV reports and
the coverage run logs are in the rehearsal's private `coverage/` folder.

## Deployment and recovery

The [deployment script](../../scripts/release/Test-Deployment.ps1)
verified every mounted program file on each start. The six successful
starts returned the expected OpenAPI version, served both shells, passed
all three health checks and registered a new worker. The platform
connections used PostgreSQL TLS with server identity verification.
One pending operation, its business receipt and changed row, a saved
filter and a message acknowledgement survived each transition.

| Action | API | Time from start to verified data |
|---|---|---:|
| Candidate startup | 1.10.0 | 8.977 s |
| Repeat build on the same databases | 1.10.0 | 9.286 s |
| Restore configuration | 1.10.0 | 8.851 s |
| Roll back both programs | 1.9.0 | 9.280 s |
| Return both programs to the candidate | 1.10.0 | 9.725 s |
| Start on the restored platform database | 1.10.0 | 8.943 s |

The host rejected an unsupported engine before opening its port.
Shutdown, rejection and recovery together took **12.442 seconds**.
The two software versions used identical packaged SQL resources. No
schema change or downgrade was attempted.

The rehearsal also took a PostgreSQL dump and restored it to a new
database on the disposable platform server. Shutdown through final
verification took **10.300 seconds**. The snapshot age at verification
was 10.855 seconds. This small fixture tests the restore procedure on
one server. Recovering a production cluster, the original business
database or a longer interval of changes needs separate evidence.
Compose removed the test containers and networks. See the private
`annper-b1d5e9d0d532.jsonl` record.

## Workload measurements

The [change profile](../../server/host/src/test/java/dev/mars/annper/acceptance/InteractiveChangeProfile.java)
used 50 different Keycloak editor sessions. Each of ten measured rounds
started 40 single-order reads and ten atomic updates together. The insert
and delete profile then used one editor in 20 separate rounds. Each
profile excluded one warm-up round. All measurements include HTTPS
transport and receipt of the complete reply.

| Operation | Timed requests | p95 | Additional measurement |
|---|---:|---:|---:|
| Single-order read | 400 | 185.838 ms | p99 212.560 ms |
| Update 100 orders | 100 | 414.099 ms | Maximum 424.995 ms |
| Insert 100 orders | 20 | 198.375 ms | Maximum 204.570 ms |
| Logically delete 100 orders | 20 | 190.023 ms | Maximum 206.762 ms |

The host health probe averaged 3.205 ms and the business database
round trip averaged 1.010 ms. Every measured batch stayed within the
two-second target. The test checked row identities, versions, receipts,
regional isolation and the number of active orders. Delaying row 100
in an additional update forced a timeout after 1.119 seconds. All 100
rows remained unchanged and no receipt was created. See private report
`profile-43829b316563.json`.

### Large selection

The [read profile](../../server/host/src/test/java/dev/mars/annper/acceptance/InteractiveReadProfile.java)
traversed 10,000 EU orders with ten projected fields per row. It
verified all IDs in order, skipping a UK order in the middle of the
range. For every cursor it requested an uncached page, the same page
again and then a conditional response using the returned validator.
The two complete bodies matched and every HTTP 304 had an empty body.

| Path | Requests | p95 per page | p99 per page | Sum of request times |
|---|---:|---:|---:|---:|
| PostgreSQL read | 200 | 41.896 ms | 45.196 ms | 6.334 s |
| Host cache | 200 | 14.997 ms | 17.310 ms | 2.114 s |
| Conditional read | 200 | 14.209 ms | 16.213 ms | 2.000 s |

The HTTPS probe averaged 3.006 ms and the database probe averaged
1.310 ms. The timing starts at the client and ends when the response
arrives. Each complete set of pages transferred 1,995,196 body bytes.
The sums exclude rendering and are not end-to-end percentiles.
The 100-column workload and time to a usable screen at that size remain
unverified. See private report `profile-cf8b7c9a079c.json`.

### Cleanup after failed changes

After 12 warm-ups, the [cleanup profile](../../server/host/src/test/java/dev/mars/annper/acceptance/CleanupProfile.java)
forced 334 cancellations, 333 timeouts and 333 rejections. All 1,000
operations left the two business rows unchanged. No receipt was written.
Each checkpoint showed three platform connections, zero business
connections, nine host temporary files and zero database temporary files.
Host handles went from 875 to 857. See private report
`profile-dab7782b2546.json`.

### Offline checks

The [release check](../../scripts/release/Test-ReleaseSecurity.ps1) ran
Trivy 0.72.0 offline on the same distribution after the workload runs.
Report `security-57dec8fe` recorded no high or critical matches among
427 UI and 277 Java package entries. The source, release scripts and
rehearsal logs produced no secret detections.

Trivy could not infer all dependency versions from the POMs. Dependency
checks used the UI lockfile and packaged Java files. The Java package
inventory identified 261 of 267 JAR paths. The six remaining paths
were the Quarkus launcher, generated bytecode and transformed bytecode
for the two programs. File checksums include those six. These results
are limited to the scanner's local databases and detectable packages.

## How to review the slice

The [signed-in browser journey](../../server/host/src/test/java/dev/mars/annper/acceptance/HubJourneyIT.java)
uses Chrome, Keycloak, an HTTPS host, a worker and separate platform and
business PostgreSQL databases. The [Workspace workflows](../../ui/tests/workflows.test.tsx)
and [Studio publication tests](../../ui/tests/studioPublication.test.tsx)
use HTTP fixtures for controlled changes in timing and permissions.

| Case | What to inspect | Evidence |
|---|---|---|
| 01 · Studio grants | The proposer cannot approve a grant. A revoked support user still receives HTTP 403 after republishing. | Browser journey, PostgresStoreTest |
| 02 · Draft boundary | A draft remains unavailable to Workspace. Preview returns an isolated role projection bound to the requested generation. | Browser journey, PolicyCompilerTest, DefinitionReviewTest |
| 03 · Review | Check effective user impact, independent reasons and exact review scope. Failed validation or loss of a reviewer cancels the queue. | Studio publication tests, PostgresStudioTest, ScheduledPublicationIT |
| 04 · Publication | A dirty customer form survives a compatible title change. Changed constraints require explicit revalidation. Revoking access removes protected edits. | Browser journey and Workspace workflows |
| 05 · Withdrawal | Withdraw through Versions with an activation pending. Confirm refusal of new work, preservation of save status, cancellation of the schedule and fresh independent reviews before recovery. | Browser journey, PostgresStudioTest |
| 06 · Identity | Confirm cookie protection, passive activity, expiration, remote revocation and provider sign-out. | KeycloakIT, BrowserSignInIT, StoreConformance |
| 07 · Authorization | A reader cannot reuse an editor's validator or see credit limits. A stale definition, disabled Save command and terminated session fail the next relevant request. | Browser journey, BusinessAccessTest, HubReadCacheTest |
| 08 · Orders | Check exact amounts, customer-name search, saved filters, clearing criteria, page boundaries, expiry and forced refresh. | Browser journey, Workspace workflows, OperationsHubTest, HubReadCacheTest |
| 09 · Changes | Compare generated keys, versions, logical deletion, receipts and counts. Delay row 100 and confirm complete rollback. | Browser journey, PostgresProviderTest, InteractiveChangeProfile |
| 10 · Concurrent edits | Review the proposed and latest values before saving again. Confirm independent telephone and notes edits survive. | Browser journey and Workspace workflows |
| 11 · Lost reply | Interrupt acceptance and commit acknowledgement. Reopen by the existing operation identity and check status without replay. | Browser journey, Workspace workflows, PostgresStoreTest |
| 12 · Interrupted delivery | Stop the worker, change a customer and recheck customer and order validators. Restart delivery and verify one durable effect. | Browser journey, PostgresStoreTest, WorkerIT |
| 13 · Interaction | Check keyboard navigation, focus, detached windows, two viewport sizes, four zoom levels and forced colours. Speech needs a separate observation. | Browser journey, ShellChecks and Workspace workflows |
| 14 · Operational failure | Interrupt connectivity, fail a read and withdraw the app. Check redacted diagnosis by correlation ID and denial after support revocation. | Browser journey, Workspace workflows and cleanup profile |

### Read and publication boundaries

The [cache tests](../../server/host/src/test/java/dev/mars/annper/api/HubReadCacheTest.java)
exercise session, subject, application, region, policy, fields, lookup mode,
filters and cursor isolation. Entries expire after 30 seconds for orders,
60 for customers, 300 for products, employees, regions and layout, and
900 for sales. Inventory and associations always read through. Each host
holds at most 256 entries of at most 128 KiB of serialized data each.
The [client tests](../../ui/tests/conditional.test.ts) check fresh authorization,
forced reads, mismatched validators, eviction, logout and save uncertainty.

The [store tests](../../server/adapters/src/test/java/dev/mars/annper/adapter/store/postgres/PostgresStudioTest.java)
hold a transaction open so rollback competes with a due publication and
new work. A previously admitted save retains its own outcome. Withdrawal
clones the current definition if no draft exists. An existing draft
survives, with a new generation and no inherited approvals. The audit
records who withdrew which version and why.

## Remaining owner checks

| Owner | Evidence still required |
|---|---|
| Product and accessibility reviewers | Follow the desktop review below and record actual speech, focus and any differences from Unify. Confirm the two-screen workflow and review any incomplete case details against the approved fixtures. |
| Identity, infrastructure and database owners | Verify the deployed issuer, session and proxy settings, HTTPS ingress, certificates, database grants and selected business objects in the intended environment. The automated checks use disposable services. |
| Operations and support | Agree on recovery authority, escalation and retention. Confirm backups and restore objectives at operational scale. A fresh local snapshot does not establish continuous recovery or monthly availability. |
| Security and release owners | Review the development contract under ADR-023, complete independent assurance and decide Gate D. No production promotion is part of this rehearsal. |

### Desktop review

Use only synthetic data. Record OS, browser, screen reader, version, zoom,
screen, key sequence, spoken words, expected outcome and disposition.
Compare the [original usability review](2026-12-19-usability/index.html)
and the [browser cases](../TECHNICAL_DESIGN.md#browser-verification).

1. Sign in as an editor and use the keyboard to reach the selected order.
   Check the announced row, column, amount and sort direction. Apply a
   filter with no matches and clear it. Record the resulting focus.
2. Open the customer picker and press Escape. Confirm focus returns to
   the invoking control. Edit a customer and trigger a concurrent edit
   from a second session. Check that the original, current and proposed
   values are distinguishable and Cancel keeps the draft.
3. At 200% zoom detach a screen, close its opener and return to the
   remaining window. Check the available navigation, alert and save
   status without a pointer.
4. In Studio, undo a title edit and open preview. Read the impact,
   application, target, digest and review state before confirming a
   publication. Cancel withdrawal and check that focus returns to the
   correct version.
5. Withdraw the application in the disposable run. Check that Workspace
   announces lost access and that Recent operations remains usable.
   Record any missing or duplicate speech separately from automated findings.
