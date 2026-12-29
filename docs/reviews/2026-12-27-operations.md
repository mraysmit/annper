# Operations Hub in Studio and Workspace

27 December 2026 · Phase 3 · API 1.2.0 · Metadata and compiler 1.1.0

## Start from an empty platform

Use the [host settings](../../README.md#browser-sign-in) on each host.
The approved business schema is separate from platform storage. Its owner
installs the [receipt migration](../../server/adapters/src/main/resources/db/business/V1__provider_receipts.sql)
and provisions the D-010 objects and role grants under ADR-022. The
[test schema](../../server/adapters/src/test/resources/provider/operations_hub.sql)
includes example data and belongs only in disposable databases.

1. Sign in through the host. Use the Studio link on Workspace. The deployment
   supplies two or more administrator subject IDs. An administrator has
   no automatic application, authoring or approval rights.
2. In **Studio access**, propose a Configurator, a Security administrator
   and three different approvers for Layout, Connection and Security.
   Supply a reason for each action. A different administrator approves
   each grant. The recipient cannot approve, grant or revoke their own role.
   Grant Database owner separately to maintain logical bindings.
3. As Configurator, choose **Create draft**. Edit the titles, labels and
   enabled commands in Screens. **Save draft** records a new generation.
   Connection lists the four approved bindings. A database owner can
   correct bindings within the registered catalogue.
4. As Security administrator, use **Roles and users** to assign the
   provider's stable subject IDs to editor or reader. No password or
   provider group is part of a draft. Map the verified ID token's
   `region` claim to EU or UK. The qualified write account covers EU only.
5. Validate the draft. The first publication requires all three areas.
   Reviewers compare the candidate with the published definition under
   **Review** and approve their own area with reasons. Contributors cannot
   approve. An edit invalidates prior approvals even after undo. Revoking
   an approval role removes that user's outstanding review.
6. As Configurator, refresh and choose **Publish**. The host rechecks the
   digest, provider capabilities, grant eligibility and publication revision.
   Activation, audit and removal of the reviewed draft commit together.
   An unsuccessful release leaves the previous definition active.
7. In Workspace, open the order register or customer records. Save and
   delete require current permissions and the original row version.
   Use **Sessions** in Studio to terminate local sessions for a subject.
   The user's own **Sign out** also requests provider logout.
8. To revert a published definition, open **Versions** with no open draft
   and choose **Roll back** on a superseded version. This restores the
   application definition. It does not reverse committed business writes.

## Scope

The [contract](../../server/host/src/main/openapi/openapi.json) describes
Studio state and commands, the published layout, dataset pages and changes.
Use a fresh verified session and the current definition digest. Changes
require a matching origin, origin-only referrer and `X-Annper-CSRF: change`.
Commands are online only. The server rejects changes to managed fields.
For interrupted responses, follow [Recover a save](#recover-a-save).
A stale edit opens the original, latest and proposed values for review.
Use latest discards the edit. Use mine retains edited fields against the
latest version and requires an explicit save.

The fixed Operations Hub catalogue supplies the two screen kinds, field
types, three code lists and three lookup bindings. The browser cannot
supply SQL, physical object names, a row partition or additional permissions.
The session-only 1.0.0 definition format remains readable for display.
Business screens require a 1.1.0 layout. Reuse of cached business data is
disabled. Only the approved Operations Hub profile is implemented.

## Recover a save

The API 1.3.0 candidate adds one status operation for the signed-in subject.
Use **Check status** while the dialog is open. Closing it discards the local
draft. After a restart or sign-in, choose **Recent operations** in Workspace.
The list shows up to 20 saves with unresolved work first. It remains available
to the same user after withdrawal of the definition. It contains the dataset,
operation reference, start time and outcome. The browser does not persist
drafts or keys.

| Outcome | Action |
|---|---|
| Committed | Refresh the relevant screen if still authorized. Do not submit again. |
| Conflict | Compare the latest version with your edit before deciding what to save. |
| Rejected or failed | Correct the problem and save only after confirming the earlier change did not commit. |
| In progress, unconfirmed or missing | Keep the original dialog open when possible. Check again and give support the operation reference and time. Never assume that a missing reply means a rollback. |

`GET /api/v1/hub/operations` lists recent saves. Use `?id=<operation-id>`
for one reference or `?dataset=orders` or `?dataset=customers` with the original
`X-Annper-Request-Key` header. Other users' references and unknown references
both return an empty list. The server checks the business receipt and its
ordered row versions against the reserved identity, input digest and count.
It can record a proven commit in platform storage. It never dispatches a
business change during a status check.

Pending operations block fresh keys for the same user, application and
dataset across tabs. This conservative scope can delay unrelated edits in
that dataset. If a reservation has no matching proof, retain the evidence
for investigation. Recovery is triggered by a status read. Automated
background settlement and delivery of post-commit effects remain separate.

### Recovery checks

On 27 December 2026 the API 1.3.0 candidate passed Maven verification
with 161 Java tests and 42 UI tests, plus nine separate contract checks.
No tests were skipped. The source comparison verified 300 legacy files
and 121 references. ADR-023 approval for this version is pending.

The [Chrome test](../../server/host/src/test/java/dev/mars/annper/acceptance/HubJourneyIT.java)
uses disposable databases and a temporary Keycloak realm. It interrupts
two successful customer save responses at the browser transport layer.

1. **Check status** confirmed the first change. Chrome sent one change
   request. The receipt count rose from seven to eight.
2. For the second save, a temporary test trigger also suppressed platform
   settlement. A fresh request key was refused. After closing the browser
   and restarting the host, another subject saw no matching operation.
   The owner signed in with a new browser and opened **Recent operations**.
   The original reference showed a confirmed commit. Nine receipts remained
   and the customer had the intended phone number.
3. Two sessions then edited the same customer. One changed the phone and
   the other edited notes. After a conflict, **Use mine** preserved the
   other session's phone update. The second save required explicit confirmation.
4. With the publication withdrawn in the disposable store, application
   and row reads were refused. The owner could still check the original
   reference. Anonymous access was refused.

The [store tests](../../server/adapters/src/test/java/dev/mars/annper/adapter/store/conformance/StoreConformance.java)
check competing fresh keys and keep an unresolved operation visible even
after 22 newer completed operations. The earlier release rehearsal below
covers API 1.2.0 only.

## Verification

The [Chrome journey](../../server/host/src/test/java/dev/mars/annper/acceptance/HubJourneyIT.java)
uses disposable Keycloak and separate PostgreSQL instances. It creates
nine identities, tests grant separation and publishes the reviewed definition.
It checks order filtering, customer editing, UK isolation, hidden credit,
key reuse, version conflicts, logical deletes, receipts, administrator
termination and provider logout. The [release rehearsal](../../README.md#rehearse-deployment-and-rollback)
runs this test against the packaged host. Use the full build after changing
the UI. A Java-only build may contain stale browser bundles.

| Test | Observed result |
|---|---|
| First publication | A grant proposer could not approve their own request. The configurator could edit a caption but could not assign users. Publication failed before review and succeeded after three independent approvals. Repeating the publication returned a conflict. |
| Workspace | The edited title appeared in Workspace. The EU editor saw O51 and O52. Filtering for Confirmed left O52. The UK reader saw O53 and received neither the credit field nor its value. A direct write by the reader was refused. |
| Business changes | The browser saved C41. API calls inserted, updated and logically deleted an order and a customer. A stale version conflicted. Repeating a successful request returned its original result. The business store held seven receipts. |
| Sessions | Terminating the editor's sessions made the next session read return 401. After provider sign-out, the reader had to sign in again. |

The rehearsal saves screenshots of the three screens in
`source/server/host/target/shells/` under its private run directory.
They contain synthetic data.

Mark Raysmith approved API 1.2.0 and metadata schema and compiler 1.1.0
for this scope subject to successful verification. On 27 December 2026
the packaged release passed all 159 Java tests, 42 UI tests and nine
contract checks with no skips. The Unify comparison ran in the full
verification workspace. The two Linux packaging builds omit that external
reference. Both produced identical manifests for 268 runtime files.
All 164 build inputs matched the working tree.

| SHA-256 | Value |
|---|---|
| Source archive | `B1A5857DBE838380F55475558928F1E7BA534B35CF1A3B5F85DA8A0815A48EC2` |
| Runtime file manifest | `AD4322B34CADE80E273DC1BBF54E37A09001A02C6CCC668EA9C43DC1BB2BB8A3` |

The [deployment rehearsal](../../README.md#rehearse-deployment-and-rollback)
used separate disposable PostgreSQL 19.0 servers. The previous release,
candidate and restored previous release passed health and worker checks.
Rollback retained platform schema V4, two pending operations, one operation
with a row count and one business receipt. Flyway reports verification
through PostgreSQL 18. The deployment check ran without sign-in. The
authenticated tests exercised the same candidate separately.

The [offline scan](../../README.md#check-release-dependencies-and-secrets)
found no high or critical vulnerabilities in 427 UI and 274 Java package
entries and no secret matches. Trivy could not resolve a dependency
version in a source POM. It scanned the packaged JARs directly.

The local realm uses HTTP on a loopback port. Chrome connects to the
host over HTTPS using a test-only certificate. These tests do not qualify
a production issuer, proxy, business database or deployment. Gate D and
production approval remain open.
