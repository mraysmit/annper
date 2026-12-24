# Gate C architecture review

24 December 2026 · D1 step 8 · Operations Hub · Order register and Customer records

**Result · Hold.** Mark Raysmith approved the six first-slice defaults and deferrals on 24 December. [Gate C](../../controlled/annper-migration-master.md#gate-c--architecture-approved) remains open. Do not start D2 or D3. The security review found outstanding package advisories, the PostgreSQL qualification decisions need owner review and several [design §35](../../controlled/annper-modern-web-system-design.md#35-definition-of-implementation-ready) conditions remain unmet.

## Evidence checked

The [release rehearsal](../2026-12-24-deployment/index.md) identifies the exact working copy, build images and manifests. All 115 build inputs matched the files in the tested copy at review time. The release includes uncommitted work. Its base commit alone cannot recreate it.

- Rechecked the source archive, verified inputs, previous and candidate distributions and the second build. All 254 candidate runtime files matched the repeat manifest. The three deployment records show successful health checks and preserved recovery data across rollback.
- Examined the 11 Java test reports (109 passes, zero failures, errors or skips) and the 38 passing UI tests. Reran the six [fixture checks](../../../tests/contracts/Test-OperationsHub.mjs). They cover the mapping for 14 scenarios and six rejection cases. The business journeys still need live execution at Gate D.
- Examined [OpenAPI 1.0.0](../../../server/host/src/main/openapi/openapi.json). The single operation accepts typed scalars. Its three schemas are Values, Issue and Problem. They expose no driver or framework types. [Settings tests](../../../server/host/src/test/java/dev/mars/annper/acceptance/SettingsIT.java) and the [outage test](../../../server/host/src/test/java/dev/mars/annper/acceptance/PlatformDatabaseIT.java) check for the fixture password in output. D1 has correlation evidence for HTTP, jobs and errors. End-to-end provider telemetry is still due.

## Gate criteria

| Criterion | Finding | Disposition |
|---|---|---|
| D-001, D-005, D-008 | ADR-012 selects the UI and toolchain. ADR-004 establishes interactive OpenID Connect with a server session. | Decisions recorded. Live sign-in and cross-host revocation are D2 work. |
| D-004 and D-013 | PostgreSQL 19.0 passed both D1 suites. The provider boundary and Flyway warning are detailed below. | Database owner and migration lead to record qualification separately. |
| D-002, D-003, D-007, D-014, D-015 and D-016 | [ADRs 015–020](../../controlled/annper-architecture-decisions.md#adr-015--service-transport) record the owner's decisions and review triggers. | Satisfied for the first slice. |
| D-021 | ADR-011 admits a single business target. The platform reservation and provider receipt do not constitute two business write targets. | No provider pair admitted. Keep dual-source writes blocked. |
| Build, contracts, secrets | Repeat builds and software rollback passed. Secret scan had zero detections in the checked inputs. [Dependency findings](#dependency-and-secret-checks) remain open under NFR-SEC-003. | Technical lead and security owner to review the suite dependency set and repeat the scans and release checks. |

## PostgreSQL qualification

**D-013 · Platform store.** The [shared suite](../../../server/adapters/src/test/java/dev/mars/annper/adapter/store/conformance/StoreConformance.java) supplied 27 checks for version history, publication races, admission and deduplication, job ownership, lease expiry, cancellation, restart, migration in both directions and backup restoration. Two [PostgreSQL checks](../../../server/adapters/src/test/java/dev/mars/annper/adapter/store/postgres/PostgresStoreTest.java) add lock ordering and immutable history. The D1 store suite passed. Unknown engines fail startup. A second engine is due before Gate E.

**D-004 · Business provider.** The [11 provider tests](../../../server/adapters/src/test/java/dev/mars/annper/adapter/provider/postgres/PostgresProviderTest.java) cover typed values, audit fields, generated keys, exact affected counts, one winner on concurrent edit, scope, cancellation, timeouts, transaction rollback and receipt recovery after a lost commit reply. The [restricted fixture role](../../../server/adapters/src/test/resources/provider/business.sql) cannot rewrite receipts. [ADR-021](../../controlled/annper-architecture-decisions.md#adr-021--postgresql-business-write-evidence) proposes the outcome strategy for this tested scope. The test drives reconciliation. Authorized lookup, automated reconciliation and durable effects are still D6–D7 work.

**Limits.** Both suites meet the D1 test list in [ADR-013](../../controlled/annper-architecture-decisions.md#adr-013--postgresql-as-the-first-database). Flyway 13.12.2 reported that its verification extends through PostgreSQL 18. The database and migration owners must review the 19.0 results and record the supported combination or require another tested combination. No claim extends to arbitrary procedures, queries or schemas.

## Dependency and secret checks

Trivy 0.72.0 ran offline against the 24 December 2026 databases. The secret scan of the production source archive, release scripts and rehearsal logs returned zero detections. The Java scan used root filesystem mode on the candidate distribution and identified 260 package entries with zero high or critical findings. The UI scan included development dependencies and identified 467 entries. Seven advisory matches remain for review.

| Locked package | Scope | Findings |
|---|---|---|
| react-router 7.18.2 | UI dependency | High · [CVE-2026-139995](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f), [CVE-2026-139996](https://github.com/advisories/GHSA-qhgm-jj2j-75wj), [CVE-2026-139998](https://github.com/advisories/GHSA-x8j4-g9rr-8j87) |
| tinypool 1.1.1 | Test dependency | Critical · [CVE-2026-104848](https://github.com/advisories/GHSA-5gmw-xhrv-c9v3), [CVE-2026-104849](https://github.com/advisories/GHSA-85c8-ppgw-ccpr) |
| vite 6.4.3 | Build and development dependency | Critical · [CVE-2026-140097](https://github.com/advisories/GHSA-p4f5-76q4-ffq7). High · [CVE-2026-112942](https://github.com/advisories/GHSA-587h-7wmj-h5pm) |

These are version matches. Applicability depends on the use of the affected features. For example, the host serves static Vite output. It does not run Vite's development server or render React on the server. Record an evidence-backed disposition per advisory. Coordinate any version changes across the suite under ADR-012, update the lockfiles, rebuild and rescan. No exception was granted.

The checks cover the specified application files. Base image packages, full history and the wider development environment are outside this scan. The cached vulnerability and Java databases were dated 24 December 2026 at 07:22 and 00:59 UTC respectively. Advisory counts can change with later databases.

To reproduce, use the [release outputs](../../../README.md#rehearse-deployment-and-rollback) with Trivy's vulnerability and Java databases already downloaded. Run these commands from the run directory after extracting `source.tar` to an empty `scan` directory and copying the release scripts and rehearsal logs into it. Keep raw reports private. Check that the Java report lists packages from both applications before interpreting a zero count.

```powershell
$offline = '--offline-scan', '--skip-db-update', '--skip-java-db-update', '--format', 'json'
trivy fs @offline --scanners secret scan > secret.json
trivy fs @offline --scanners vuln --include-dev-deps --list-all-pkgs --severity HIGH,CRITICAL scan/ui > web.json
trivy rootfs @offline --scanners vuln --list-all-pkgs --severity HIGH,CRITICAL candidate > java.json
```

## Design section 35

| Item | Evidence and outstanding action | Owner |
|---|---|---|
| 1 · Authored metadata and objects | Partial. The [approved logical catalogue](../../../tests/fixtures/operations-hub.mjs) names the screens and bindings. D-010 still needs an object catalogue and connection policy. Record design-time definitions before the slice. D4 will exercise the authoring workflow. | Product and database |
| 2 · Behaviour and dispositions | Satisfied at the planning boundary. Gate B approved the scenarios, D-017 dispositions and D-021 scope. | Product and test |
| 3 · Gate C | Open. See the criteria above. | Migration technical lead |
| 4 · Versioned contracts | Partial. The scalar API and fixture have versions. Establish compatible slice versions and change rules for the metadata schema and compiler, policy, provider, component interfaces and telemetry. The Maven snapshot version alone cannot do this. | Technical lead with security, database, UI and operations |
| 5 · Boundaries and assignments | Partial. D2 assigns threat modelling to security. D8 and D9 assign keyboard, speech, scaling and recovery evidence to UI and test. Review boundaries for browser, host, worker, provider, secrets, support access and telemetry with security and operations. | Security, operations, UI and test |
| 6 · Foundation and least privilege | Present at D1 scope. The rehearsal isolates databases and the provider fixture uses a restricted writer. Define the real application's read and write grants under D-010. | Operations and database |
| 7 · Traceability | The [matrix](../../generated/annper-requirements-traceability.md) includes functional and design IDs. Six fixture checks passed. Production scenario results remain due. | Test |
| 8 · Acceptance | Pending. Gate B catalogue approval and the six architecture decisions do not approve the Phase 3 plan. Record dated acceptance for product, security, database, UI, operations and test. | [Named owners](../../controlled/annper-document-control.md#7-approval-record) |

## Next decisions

1. **Database.** Set D-010 for `ops-db`. Map `orders-view`, `customers-query`, `products-view`, `employees-view` and both write targets to approved objects and grants. The fixture uses keys such as `O52` and `C41`. [ChangeSet.Edit](../../../server/core/src/main/java/dev/mars/annper/changes/ChangeSet.java) and [BusinessProvider](../../../server/core/src/main/java/dev/mars/annper/changes/BusinessProvider.java) use numeric keys. Decide whether those codes map to numeric keys or require a typed-key contract. Prove a lossless round trip including the inactive customer binding, row versions, region scope, exact money and read-only lookups before enabling the mapping.
2. **Security and operations.** Resolve the advisory findings, record the scope of PostgreSQL support and review the boundaries above. Retain versioned evidence of each disposition.
3. **Technical lead and owners.** Complete the versioned contract set, review all eight items and record the gate decision separately from individual ADR approvals.
