# Operations Hub published access

27 December 2026 · Phase 3 · D2 and D3

## API compatibility

The only addition to API 1.0.0 is `GET /api/v1/session` and its response
types. Existing clients can continue to use `POST /api/v1/values/validate`.
The [contract](../../server/host/src/main/openapi/openapi.json) and
[version manifest](../../scripts/release/contracts.json) identify API
1.1.0. All other version pins stay the same. A client that depends on the
session read must ship with a host that provides it. Roll back the packaged
client and host together.

The [host](../../server/host/src/main/java/dev/mars/annper/api/SessionResource.java)
uses the subject from the verified ID token. The API accepts no subject,
role or application selector. The response includes the subject, locale,
application ID, SHA-256 digest of the stored definition, publication revision
as a decimal string and the user's visible options. Both success and error
responses use `Cache-Control: no-store` and include a correlation ID.

## What the tests exercise

The [two-host test](../../server/host/src/test/java/dev/mars/annper/acceptance/BrowserSignInIT.java)
uses a local identity provider and a disposable PostgreSQL store. It inserts
[synthetic versions](../../server/host/src/test/resources/published-ops.json)
directly to isolate the read path. The fixture gives the signed-in subject
only Refresh on orders and gives a second subject Edit. These assignments
exist only for this test.

| Change during the same browser session | Expected result |
|---|---|
| No current publication | 403 with no user or application details |
| Publish version 1, keep version 2 approved, send forged identity and role headers | 200 for the verified subject with only Refresh |
| Publish version 2 with the subject inactive | 403 on the other host |
| Roll back to version 1 | 200 with the original digest and a new revision |
| Publish a bad digest or an unapproved target with a matching digest | 503 without leaking the bad value or returning stale grants |
| Restore the valid version, log out on one host and reuse the cookie on the other | 401 |

The [store checks](../../server/adapters/src/test/java/dev/mars/annper/adapter/store/conformance/StoreConformance.java)
exercise the actual publish and rollback operations through separate connections.
The [reader checks](../../server/host/src/test/java/dev/mars/annper/api/PublishedDefinitionTest.java)
exercise the application owner, connection, source kind, logical object,
explicit target, key, version and permitted screen commands. Products and
employees require an explicit null target. The shared client validates
response types and rejects unexpected session fields.

## Scope

No accounts or publications are installed at startup. The host checks
logical bindings against a fixed catalogue without opening a business
connection. The digest verifies the exact stored text. Deterministic
compilation of the complete definition, validation before publication,
live provider qualification and Studio publishing remain separate work.
The session response gives no authority to read rows or execute commands.
Production deployment remains outside this review.

## Verification

Mark Raysmith approved API 1.1.0 for this scope subject to successful checks.
The [release rehearsal](../../README.md#rehearse-deployment-and-rollback)
used 138 build inputs and produced matching manifests for 268 runtime files
in two clean builds. All 150 Java tests, 40 UI tests and nine Operations Hub
contract checks passed without skips. The packaged host served the reviewed
OpenAPI document. The existing validation client passed against the same host.

| SHA-256 | Value |
|---|---|
| Source archive | `ECCA20ED58E14AD6F0B98A1B3E2AD2AC51CA3FC47C3ED1C221B3694A68829D70` |
| Runtime file manifest | `BA676BC7D2583D20AE625E881F3C15229EAB149703CC402078A01BC5BBD157CC` |

The previous release, candidate and restored previous release passed health
and worker checks on disposable PostgreSQL 19.0. The rollback retained two
pending operations, one operation with a row count and one receipt. Flyway
reported verification through PostgreSQL 18. The deployment rehearsal kept
sign-in disabled. The separate sign-in test used the packaged candidate
with two hosts and the local provider.

The [offline scan](../../README.md#check-release-dependencies-and-secrets)
reported zero high or critical matches across 427 UI and 274 Java package
entries and zero secret detections. Trivy warned that it could not resolve
a POM version during source inspection. The separate Java vulnerability
scan examined the packaged JARs directly.
