# Deployment and rollback rehearsal

24 December 2026 · D1 step 7 · NFR-BUILD-001 · WDES-018 · Gate C remains open

The [release check](../../../scripts/release/Test-Release.ps1) took a clean
copy of the production files from a working tree based on `8b60999`. This
included the pending provider, contract, UI and test changes. Both programs
still use version `0.1.0-SNAPSHOT`, so compare the file manifests to identify
the distributions.

## Build evidence

Two fresh Linux containers compiled the same archive using Maven 3.9.11,
Temurin 25.0.1, Node 22.22.2 and npm 10.9.4. They shared only a dependency
cache. All 167 host files and 87 worker files matched byte for byte. In a
separate check on disposable files, adding a file or changing its contents
caused the [manifest check](../../../scripts/release/Distribution.ps1) to fail.

| Input or output | SHA-256 |
|---|---|
| Candidate source archive, including tar metadata | `6782c24491e4e112b232b63f3aa681d646ba46b4e63b7f95635c8a4d66cc81f4` |
| Maven build and test deployment image | `407c4423cec0cf2981055bc2c6c0dc211d9605b6669279b95997f2d1c7e91e2c` |
| PostgreSQL 19.0 image | `6b82e2d3451fb17269ec8993e3aaad8e02f8d729c8c207a0a3cb83a3e938b6b8` |
| Candidate and repeat manifests | `302316a7f8e28fb03a56e43e1e33b62c4822569adfe1e42ae4739583171da843` |
| Rollback manifest from commit `8b6099996f525c2720715af74111593a95d38802` | `1baac2ebcd521cd1c50e4621af26a5e7932ccc3daa204ac46f04b8e72b563449` |

The Windows runner used Maven 3.9.11, JDK 25 and Chrome 159.0.8154.112.
The 109 Java and 38 UI tests included real PostgreSQL transactions, backup
and restore, API compatibility, both shells, keyboard use and 200% zoom.
The packaged tests launched the candidate distribution from the Linux build.
The Windows build never replaced those packages.

## Deployment evidence

The [test environment](../../../scripts/release/compose.yaml) used separate
platform and business servers, networks and credentials. A one-shot installer
applied the business migrations from the candidate. The host and worker
received only the platform account. Each deployment mounted existing packages
read-only and checked their hashes inside both containers.

| Deployment | OpenAPI endpoint | UI pages | Live, ready and well | Distinct worker IDs |
|---|---|---|---|---|
| Previous | 404 | Both served | All up | 1 |
| Candidate | 200, version 1.0.0 | Both served | All up | 2 |
| Restored previous | 404 | Both served | All up | 3 |

One synthetic pending operation in the platform database and one matching
receipt with row 42 at version 2 in the business database survived both
switches. No recovery command was replayed. The rehearsal removed the
temporary services and database volumes after the final checks.

## Limits

This checks software rollback with compatible schemas. It does not qualify
a destructive schema downgrade, automatic reconciliation or a production
rollout. Flyway 13.12.2 reports verification through PostgreSQL 18. Both
PostgreSQL adapters still require Gate C review. The inventory excludes
development files and test dependencies. Vulnerability scanning and release
approval remain outstanding.

Follow the [rehearsal instructions](../../../README.md#rehearse-deployment-and-rollback)
to produce a fresh local record. Build outputs and logs stay under the ignored
`artifacts/` directory.
