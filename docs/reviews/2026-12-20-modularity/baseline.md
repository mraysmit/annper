# M01 · Workspace and Studio reference baseline

**20 December 2026** · [Backlog](../../tasks/TASKS-2026-12-20-ui-modularity.md) · [Source review](index.md) · [Design](../../design/DESIGN-2026-12-20-ui-modularity.md)

This record preserves the pre-migration results. [M02](test-bridge.md) tracks the validator move, the test fixtures and the subsequent Edge results.

The reference reproduces **eight known failures** alongside 112 passing contracts. Chrome passed all journeys. Edge stopped in two Studio journeys during date and time entry. These are separate observations. No production implementation, provider or legacy source was verified.

## Snapshot and runner

The comparison uses the working tree over `464ea607487b7a0430d3c56ae1257c55f025db2c`, including uncommitted browser changes and both untracked topic files. Before adding M01 tests, all 42 [inventory](index.md#snapshot-inventory) line counts and normalized SHA-256 prefixes matched. The 160 primary ranges covered lines 1 through the end of each file exactly once, totalling 16,562 lines. This is a source comparison. The [original counts](index.md#scope-and-method) describe that snapshot.

The only source differences introduced by M01 are below. Use the original inventory's CRLF normalization for these prefixes. All 43 resulting source files matched the combined inventory, totalling 16,770 lines. The existing browser runner, configuration and both application pages stayed unchanged.

Documentation validation passed with zero errors across 20 Markdown files and 546 traceability rows. The legacy source check was skipped because `LEGACY_SOURCE_ROOT` was unset.

| After M01 | Lines | SHA-256 prefix | Reviewed change |
|---|---:|---|---|
| [Contract runner](../../../tests/contracts/Test-Mockups.cjs) | 1,853 | `118074d809184ccb` | Line 1796 gives RT-12 a narrower description. Lines 1834–1837 invoke the probes. The existing session check moves to 1840–1853. |
| [Modularity checks](../../../tests/contracts/modularity.cjs) | 204 | `2d5e74a413c5bafe` | Lines 1–53 compare reference and required outcomes. Lines 54–204 exercise the real inline functions through the reference fixtures. Test engineering owns both files through M02. |

The [configuration contract](../../../tests/fixtures/mockup-baseline.json) matched all three files without recording new digests. These SHA-256 values cover canonical JSON with sorted object keys and preserved array order. The inventory hashes the files including their JavaScript wrappers.

| Configuration | Canonical SHA-256 |
|---|---|
| [Workspace sample](../../../prototype/config/workspace-sample.js) | `d695372fccb8140c002c543393daa31da194e03849d81205ef138e31dd0fb8f7` |
| [Studio metadata](../../../prototype/config/studio-metadata.js) | `1727d8dd854e009d5ac1ced8037f54422ed4d87c870ca01c02f87ced12e88e35` |
| [Studio fixtures](../../../prototype/config/studio-fixtures.js) | `76e356dc102a43d7bc7a4cc9fec48e4b59747447df476670cbd81a225fdff53c` |

Windows x64 10.0.26340, Node.js 24.11.1 and PowerShell 7.6.1. The [browser runner](../../../tests/browser/run.cjs) used four workers, fresh headless profiles, local files, a default 1400 × 900 viewport, en-GB and Europe/London. The live walkthrough uses real time. Other journeys use the [harness clock](../../../tests/browser/browser.cjs) unless marked for real time.

| Browser | Journey passes | Passed steps / attempted | Functions run / reported by browser |
|---|---:|---:|---|
| Chrome 159.0.8154.112 | 60/60 | 485/485 | Workspace 862/922, Studio 918/999, demo 62/66 |
| Edge 159.0.4402.72 | 58/60 | 476/478 | Workspace 862/922, Studio 888/986, demo 62/66 |

**Edge S2 and S7.** Both failed again in separate fresh profiles. The native date and time control showed a date with no time and returned an empty value after 10 seconds of test time. [S2 step 8](evidence/edge-S2.png) expected `2026-09-07T10:01`. [S7 step 6](evidence/edge-S7.png) expected `2026-09-07T08:00`. The journeys stopped before clicking Schedule, leaving seven later steps unrun. Test and client engineering own follow-up on segmented keyboard input in M02. Preserve the value assertion. These failures do not establish a scheduling service defect.

### Screenshot comparisons

Chrome, light theme, CSS pixels at device scale 1. Open the indicated sample, wait for the visible record or heading, then resize and wait for navigation transitions to finish. W13 also exercises 911 × 512 and 960 × 540. S8 also checks widths 390 and 960. Full breakpoint, accessibility and theme acceptance remains in M15.

| Surface | Desktop | Compact | Compare |
|---|---|---|---|
| Workspace `#/ops/orders` | [1400 × 900](evidence/orders.png) | [683 × 384](evidence/orders-compact.png) | Two scoped orders, first identifier and amount, summary and More |
| Workspace `#/ops/customers` | [1400 × 900](evidence/customers.png) | [683 × 384](evidence/customers-compact.png) | Northstar Retail, record 1 of 7, toolbar and form |
| Studio → Screen designer | [1400 × 900](evidence/designer.png) | [683 × 540](evidence/designer-compact.png) | Draft, Version, Publish and screen selection |

## Regression contract

Run from the repository root. Set `ANNPER_BROWSER` to each installed browser executable in turn for the last three commands.

```powershell
pwsh -NoProfile -File scripts/documentation/Test-Documentation.ps1
node tests/contracts/Test-Mockups.cjs
node tests/contracts/Test-Mockups.cjs --require-corrected
node tests/browser/run.cjs --coverage
node tests/browser/run.cjs --only "S2 Review" --steps
node tests/browser/run.cjs --only "S7 Applications" --steps
```

The normal contract run reports 112 passes and eight separate `XFAIL` results. Only the recorded observation qualifies. A fixture error, a different failure or an unexpected fix fails the baseline check. The strict run deliberately exits 1 with all eight failures against the reference. For the replacement, supply the same named observations to [checkModularity](../../../tests/contracts/modularity.cjs#L31-L52) with its default strict comparison. Keep the reference adapter separate. M02 replaces source extraction as public boundaries become available.

| Probe and owner | Reproduced at the function boundary | Required outcome |
|---|---|---|
| [duplicateDelete](../../../tests/contracts/modularity.cjs#L56-L70) · M09 change service | Two version 1 deletes of ORD-1041 with distinct tokens commit and remove ORD-1035 too. | Reject the batch. Preserve every business row and version. |
| [stock](../../../tests/contracts/modularity.cjs#L71-L98) · M11 Workspace and providers | A submits 111. After switching tabs the retained commit applies B’s 222 and clears B. | Apply 111, clear A alone and leave B’s 222 pending. |
| [refresh](../../../tests/contracts/modularity.cjs#L99-L112) · M07 client and query | B displays new. A returns false but replaces the row and changed key with old. | Keep B’s row and changed key after A completes. |
| [poll](../../../tests/contracts/modularity.cjs#L113-L126) · M10 operations | Submission and three reads give order counts 8, 8, 9, 9. | All four counts stay at 8 while settlement is held. Prove independent release and restart under M10. |
| [action](../../../tests/contracts/modularity.cjs#L127-L140) · M10 action service | The same limit check and key return two committed operation IDs. | Return the original operation and result on retry. |
| [preference](../../../tests/contracts/modularity.cjs#L141-L157) · M06 client | Failing 20 after acknowledging 30 restores 10 in storage and on screen. | Retain 30 in both places. A serialized replacement can queue the newer intent. |
| [fields](../../../tests/contracts/modularity.cjs#L158-L164) · M09 draft owner | 9007199254740993 loses one unit. False equals null. | Preserve the exact text and keep false distinct from null. |
| [schedule](../../../tests/contracts/modularity.cjs#L165-L184) · M14 release service | A due tick while viewing history leaves three releases. Returning to the draft creates the fourth. | Activate once at the first tick and clear the schedule. The second tick does nothing. M14 must also prove execution with browsers closed. |

The [source review](index.md#reproduced-behavior) records the original inputs. Controlled promise resolution and explicit ticks make these cases repeatable. They do not prove every input is reachable through the UI.

## Journey ownership

The [journeys](../../../tests/browser/journeys) supply reference examples. D numbers refer to the [first slice](../../plans/PLAN-2026-12-19-first-production-slice.md) and E numbers to the [remaining increments](../../plans/PLAN-2026-12-19-production-implementation.md). Each owner carries the observable outcome into the indicated scope. The slice is limited to Order register and Customer records with their Studio dependencies.

| Journey | Owner and delivery | Baseline example and expected outcome |
|---|---|---|
| W1 Starting the day | Client · D5, E4 | Reopen a session and retain permitted shortcuts and theme. |
| W2 Refused access | Identity and policy · D2, D5, E4 | Refuse inactive and role-less users without disclosing data. |
| W3 Order register | Workspace and changes · D5–D7 | Filter, edit and save only scoped rows. |
| W4 Customer and stock records | Workspace · D5–D7, E2, E5 | Navigate customers by key. Keep inventory, junction and tree edits with their own master. |
| W5 Actions and charts | Action service and reporting · E5–E7 | Decline execution without effects. Match chart, table and export. |
| W6 Risk manager | Policy and actions · D9 isolation, E4–E6 | Isolate Risk, restrict changes by role and distinguish Pass from Breach. |
| W7 Windows | Client · D5, D8, E4 | Reattach a detached screen only after resolving its dirty draft. |
| W8 Interruptions | Operations and client · D7–D8, E4 | Preserve edits through connection loss and purge them when the session ends. |
| W9 Refused mid-session | Policy and changes · D6–D7 | Refuse a revoked write without committing. |
| W10 Finding the way | Client and support · D5, D8, E4 | Back and Forward restore the addressed record. Restrict diagnostics to support. |
| W11 Order depth | Query, changes and output · D5–D8, E1, E7 | Page deterministically, retain failed edits and recover an unknown outcome once. |
| W12 Contention | Changes and providers · D6–D7, E2, E5 | Preserve the customer draft on conflict and settle multi-row stock atomically. |
| W13 Compact recovery | Accessibility · D8–D9 | Keep the first order visible and restore rows and focus after clearing filters. |
| S1 Configuring a change | Metadata · D3–D4, E3 | Undo and redo a caption change, locate validation errors and show impact. |
| S2 Review and publication | Release · D4, E3 | Retain eligible reviews after identical validation. Recheck authority at scheduled activation. |
| S3 Roles and users | Policy · D2–D4, E3 | Publish field and row restrictions with the application draft. |
| S4 Studio access | Identity · D2, D4, E3 | Require a separate grant approver and record revocation. |
| S5 Building a screen | Metadata and Studio · D3–D4, E1, E3, E7 | Check dependencies before delete and isolate preview and import. |
| S6 Application access | Policy and audit · D2–D4, E3 | Explain effective access and prevent contributors from reviewing their own work. |
| S7 Applications and versions | Release · D4, D9, E3 | Keep drafts separate, make history read-only and cancel a schedule on edit. |
| S8 Compact authoring | Accessibility · D4, D8–D9 | Return focus from the drawer, show Version and restore List selection. |
| Together, first and return | Test · D9, E4 | Separate themes and state survive reload. D9 additionally needs publication across authorized sessions. |
| Live walkthrough, controls and automatic demo | Demo and test · D9, E9 reference only | Replay 35 chapters, pause, resume and hand over control. Keep demonstration code outside production. |

### All 17 configuration variants

| Variants | Owner and delivery | Expected result |
|---|---|---|
| [W1 × 2](../../../tests/browser/journeys/10-workspace-start.cjs) · remove last app or shortcut destination | Client · D5, E4 | Fall back with notice or show a removable unavailable shortcut. |
| W2 × 2 · missing Workspace sample or inactive person | Identity and client · D2, D5 | Stop startup or refuse entry. |
| [W3 × 5](../../../tests/browser/journeys/25-workspace-orders-changes.cjs) · revoke insert, update, delete, export or print | Policy · D5–D6, D8, E7 | Remove each command and prevent execution through other input paths. |
| W3 × 5 · remove criterion, list value or layout field, rename caption and label, restrict two fields | Query and client · D5, D8, E1, E4 | Report ignored settings, retain the old value with a warning, reflect names and enforce field visibility and editability through output. |
| [W5 × 1](../../../tests/browser/journeys/40-workspace-actions.cjs) · revoke execute | Actions · E6 | Omit the action and refuse direct navigation. |
| [S1 × 2](../../../tests/browser/journeys/80-studio.cjs) · missing metadata or fixtures | Studio · D3–D4, E3 | Identify the missing file and stop. Production must refuse unavailable definitions without falling back to demo data. |

## Static risks and open decisions

The following checks come from inspection and the [slice catalogue](../../plans/PLAN-2026-12-19-first-production-slice.md#resolve-these-sample-differences-before-freezing-the-fixture). The examples identify what to verify. They give no approval to change policy or ship a command.

| Finding | Owner | Evidence and outstanding decision or proof |
|---|---|---|
| Access and trusted scope · M05 | Security and query | Workspace’s hidden criterion references `session.dataScope`. Studio binds `user_region` to `session.region`. Agree one trusted mapping. The EU editor sees ORD-1041 and ORD-1036, excluding ORD-1042. Test empty roles, forged writes and restricted lookups at the service. |
| Cache · M05, M08 | Query and security | Both pages use 50-row DataClass settings. Orders cache for 30 seconds with parameters and security scope. Customers cache for 60 seconds by application alone while the reader cannot see credit. Prove isolation across identities, grants, scope, versions and conditional reads before enabling reuse. |
| Precision and writes · M09 | Database and product | Studio declares decimal amount and credit. Display formats do not settle storage precision. D-010 must settle types, scale, keys, versions, audit fields, relationship checks and logical deletion. The sample physically removes rows. |
| Output · M12 | Reporting and product | The sample offers Excel and Printer. Decide Gate D commands and suppress any without a complete authorized lifecycle. The 50,000-row order-export limit needs a separate approved 100,000-row E7 performance definition. |
| Review policy · M14 | Product and security | Product, Security and Test approve the sample. D-015 must settle independent reviewer rules. Keep D-023 live Studio grants separate. |
| Studio global edits · M13 | Studio and metadata | Checkpoints and temporary application swaps rely on implicit state. Test stale edits and failed undo across two applications without touching the other history or audit. |
| Commands and preview · M03, M04, M06, M13 | Client architecture | Element context and the active tab can influence dispatch. Require equivalent keyboard and pointer intents with explicit targets. Preview must have no write ports. Keep D-001 open. |

M01 records the baseline and assigns follow-up by engineering role. M02 starts with the extraction bridge and the two Edge failures. Production readiness, provider compatibility and manual accessibility checks remain subject to their existing gates.
