# Order validation in Workspace and Studio

23 December 2026 · Gate C · D-001 and D-008 · Baseline `da026fd` · Trial `ed1108a`

The packaged Java host served both browser applications. They use one generated
contract, [HTTP client](../../../spikes/qualification/ui/api.ts) and
[order editor](../../../spikes/qualification/ui/OrderEditor.tsx). The trial validates
synthetic values on loopback. It has no identity, storage, authorization, save
or publish operation. Reloading a page discards its input. Gate C remains open.

## Reproduce

Use PowerShell 7 from the repository root with JDK 25 on PATH and `JAVA_HOME`
pointing to that JDK. Install Chrome or set `ANNPER_BROWSER` to a Chrome executable.
Maven and npm need access to their repositories on a cold cache.

```powershell
mvn --version
node --test tests/contracts/Test-OperationsHub.mjs
mvn -B -ntp -f spikes/qualification/pom.xml clean verify
pwsh -NoProfile -File scripts/documentation/Test-Documentation.ps1
```

Check each exit code. After success, run the following command. Open the printed
loopback URL for Workspace and append `/studio.html` for Studio. Stop with Ctrl+C.

```powershell
java -jar spikes/qualification/target/quarkus-app/quarkus-run.jar
```

The [Maven build](../../../spikes/qualification/pom.xml) installs local tools,
runs `npm ci --ignore-scripts --no-audit --no-fund` and starts with a JVM-only
package. The [qualification script](../../../spikes/qualification/package.json)
lists installed versions, checks HTTP, generates types twice, runs strict
TypeScript, ESLint and Vitest, then builds the Vite assets. Maven repackages
with both pages before running [BrowserIT](../../../spikes/qualification/src/test/java/annper/trial/BrowserIT.java).
Generated declarations, coverage, screenshots and the JVM log stay under
`spikes/qualification/target/`. Revert by removing this trial from the build.
There is no data migration or effect on the existing applications.

## Results

`clean verify` passed in the working directory and again in a fresh local
clone of `ed1108a` using the existing dependency caches. The clone remained
clean. Both runs produced the same TypeScript declarations with SHA-256
`fe87908ea3d611fb4650fff4cc8e84f7d1ccac701ffbd0249afa54b0f3412b8b`.
The two HTML files initially differed in line endings between checkouts.
Commit `4212d6f` pins LF on those entry pages. After a fresh export from Git
and a Vite rebuild in the clone, the SHA-256 hashes for both HTML files, the
JavaScript and the CSS matched the tested local build. Documentation
validation reported zero errors across 546 traceability rows.

| Check | Observation |
|---|---|
| Environment | Windows 11 x64, OpenJDK 25, Maven 3.9.11, Quarkus 4.0.1 and Chrome 159.0.8154.112 headless |
| Proposed versions | Node 22.22.2, npm 10.9.4, React and React DOM 18.3.1, TypeScript 5.7.2, Vite 6.4.3 and Ant Design 5.26.5 all matched. The shell's Node 24.11.1 ran the six passing Operations Hub fixture checks separately. |
| Trial dependencies | openapi-typescript 7.9.1, Zod 3.25.76, ESLint 10.9.0, Vitest 3.2.7, React Testing Library 16.3.0, Java Playwright 1.65.1 and axe-core 4.12.1. See the [lockfile](../../../spikes/qualification/package-lock.json). |
| HTTP | Three passing subtests covered readiness and schema, B3 values and large decimals, and nine field rejections including numeric money and extended years. |
| Contract | The live OpenAPI 3.1 document matched [contract.json](../../../spikes/qualification/contract.json) on both reads. The generated declarations were byte-identical. The build fails on drift before compiling the UI. |
| Frontend | Type checking and lint passed. All 14 tests passed, including 11 HTTP client cases, two reducer cases and one component test. API branches reached 15/16 (93.75%) and reducer branches 7/7 (100%). The 80% threshold applies to each file separately. These figures exclude rendering and React event handlers. |
| Browser | One passing Java journey exercised both pages on one host. Six axe scans reported zero violations. All six layouts fit horizontally. |

### Synthetic HTTP examples

Send JSON to `POST /api/v1/trial/order-values`. No request identifiers, headers
or real business values appear in these examples. The 422 schema now requires
both field and code. A calendar date must have a four-digit year.

| Request | HTTP | Response |
|---|---|---|
| `{"amount":"9007199254740993.01","orderDate":"2028-02-29"}` | 200 | `{"amount":"9007199254740993.01","orderDate":"2028-02-29"}` |
| `{"amount":1.25,"orderDate":"2026-11-04"}` | 422 | `{"field":"amount","code":"invalid_value"}` |
| `{"amount":"75.00","orderDate":"2027-02-29"}` | 422 | `{"field":"orderDate","code":"invalid_value"}` |

The client rejects malformed JSON, wrong media types, invalid shapes and
unexpected statuses. A broken connection and explicit cancellation have
separate outcomes. Only a recognized field rejection directs focus to an input.

## Interaction evidence

- **Keyboard.** Tab visited Workspace, Studio, Order A, Amount, Order date and
  Validate values in order. Enter returned focus to [the rejected amount](workspace-error.png).
  Ctrl+A, typing and Enter corrected it. Focus stayed in Amount and
  [the result](workspace-valid.png) retained the large decimal and leap day.
- **Independent drafts.** Playwright held the real response for Order A.
  Shift+Tab and Right Arrow selected Order B. Its `22.30` completed first and
  retained focus and value when A completed. Left Arrow returned to A with
  `11.2` still in the input and `11.20` in the result. A separate Studio page
  started at `75.00` and left A untouched.
- **Compact layout.** At 390 × 740 CSS pixels the [invalid date](studio-error.png)
  had focus and a field description. Keyboard correction produced a
  [successful preview](studio-compact.png). The stacked result required vertical scrolling.
- **Native zoom.** The test selected 200% in a disposable Chrome profile.
  The viewport measured 675 × 402 CSS pixels at device pixel ratio 2.
  [Workspace](workspace-zoom.png) and [Studio](studio-zoom.png) both showed
  the inputs, validation button and response together after scrolling.

## Open review work

This contributes partial evidence for AT-FR-ACC-004, AT-NFR-ACC-001,
AT-NFR-UI-001 and AT-NFR-BUILD-001. No production scenario or architecture
decision is approved by this run.

| Owner | Next action for proposed review on 24 December 2026 |
|---|---|
| UI/workflow and test owners · R-009 | Add the grid, form and accessible lookups. Observe actual screen-reader speech and performance. Only Chrome was exercised. |
| Operations and technical leads · R-012 | Verify the [Windows workflow](../../../.github/workflows/modularity.yml) on a pinned image. The hosted job has not run here. Its Windows image, Java patch and Chrome can change. Review npm warnings for transitive glob 10.5.0 and whatwg-encoding 3.1.1. |
| Security and database owners | Qualify identity, grants and authorized caption publication. Resolve D-010 before physical design. Prove real provider, platform-store and restart recovery behavior. |
| Migration lead and reference owners | Revisit R-001, R-002, R-006, R-016 and R-019 with their owners. Live legacy source verification was skipped because the reference root was unavailable. No baseline was regenerated. |

The prototype, its browser suites and the modularity experiment were left untouched.
See the [remaining Gate C criteria](../../controlled/annper-migration-master.md#gate-c--architecture-approved).
