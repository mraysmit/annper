# UI modularity review · 20 December 2026

[Design](../../TECHNICAL_DESIGN.md#component-boundaries) · [Tasks](../../IMPLEMENTATION_PLAN.md#ui-acceptance-register) · [M01 baseline, test changes and browser evidence](baseline.md)

The line ranges and fingerprints below describe the original snapshot. See the [M02 change record](test-bridge.md#source-changes-since-m01) for changes since M01, the [fixture catalogue](test-bridge.md#test-entry-points-and-remaining-dependencies) for moved test helpers and the [current inventory](../../../tests/fixtures/reference-inventory.json) for the reorganized files.

## Scope and method

This working-tree snapshot covers **42 files and 16,562 physical lines**. Each line, including markup, styles, comments, sample data and whitespace, occurs in exactly one primary range below. The first three tables split the two applications and the extraction suite by responsibility. The supporting-file table assigns the remaining files as units. Work IDs identify where to handle each range. Lines with several responsibilities may be split between modules.

The review combined automated whole-source inspection with targeted tracing of state changes, calls, rendering, authority and asynchronous completion. JavaScript parsing covered scripts in HTML and standalone JS and CJS, including inline callbacks. The inventory counted 3,240 function nodes, 1,336 assignment or update expressions and 18,050 call or construction expressions. PowerShell parsing covered both scripts. Configuration, the command launcher and static content were included in the ownership pass. This is static coverage. Manual tracing focused on boundary risks. It does not establish execution coverage, correctness of each line or a complete manual sign-off.

The scope covers the root launcher, prototype sources and configuration, documentation scripts, reference tests and usability report HTML, including untracked working files. The links use current paths under `prototype/`, `scripts/documentation/`, `tests/` and `docs/reviews/`. The line ranges and fingerprints describe the original files before relocation. Exclusions are prose and its examples, screenshots, Git and editor history, baseline manifests and external legacy sources. No production service implementation is present. References to server behavior describe requirements for the build.


## Reproduced behavior

On 20 December, all 112 existing contract regressions passed. The following additional probes ran in memory against the source in this snapshot, using the [test runner's extraction helpers](../../../tests/fixtures/reference.cjs#L27-L90), synthetic state and controlled completion order. They called the indicated functions directly. These results establish behavior at the function boundary. They do not establish that the normal UI can trigger every input or interleaving. No source file or persistent business data was changed by the probes.

| Work | Reproduction using the sample data | Observed result |
|---|---|---|
| M09 | In a fresh [service fixture](../../../tests/fixtures/reference.cjs#L179-L186), submit two deletes for ORD-1041, version 1, with distinct row tokens in one order batch. | The service reported committed and removed **ORD-1041 and ORD-1035**. Both validations found the original row. At [the second removal](../../../prototype/annper-web-mockup.html#L919-L919) the second lookup returned −1, so the second splice removed the last row. Reject duplicate targets before mutation and verify each affected count. |
| M11 | In the [inventory fixture](../../../tests/fixtures/reference.cjs#L143-L155), prepare available quantity 111 on the first stock row. Retain the save callback, activate another inventory instance and give the same row quantity 222. Invoke the original callback. | Available quantity became **222**. The first draft remained and the second was cleared. Preserve the submitted instance, values and versions independently of the current tab. |
| M07 | Call [loadScreen](../../../prototype/annper-web-mockup.html#L1761-L1795) twice in refresh mode on one ready grid. Hold both query promises. Complete B with row key new, then A with key old. Use the real grid loader with inert chrome and selection handlers. | B returned true and displayed state held new. A returned false but the state now held **old**. Compare state after completion even when the caller reports the result was ignored. |
| M10 | Repeat [RT-12](../../../tests/contracts/Test-Mockups.cjs#L1691-L1699), recording the order count after submission and after each of three status calls. | Counts were **8, 8, 9, 9**. The second poll settled the change. The existing assertion catches a second insertion but cannot prove a read has no effect. |
| M10 | Submit the first [RT-14](../../../tests/contracts/Test-Mockups.cjs#L1713-L1722) limit check twice with the same action inputs and idempotency key. | Both returned committed with **different operation IDs**. The stand-in allocated a second operation. |
| M06 | Exercise [savePreference](../../../prototype/annper-web-mockup.html#L1137-L1150) with an in-memory setting initially 10. Request 20 and 30, acknowledge 30, then fail 20. | The acknowledged 30 reverted to **10**. Serialize writes and keep newer intent when applying an earlier failure. |
| M09 | Pass the numeric input text 9007199254740993 through [collectForm](../../../prototype/annper-web-mockup.html#L1933-L1937). Compare false and null with [sameValue](../../../prototype/annper-web-mockup.html#L1940-L1940). | Collection yielded **9007199254740992**. Equality returned **true**. Preserve raw text for typed parsing and apply field-specific equality. |
| M14 | Prepare the approved candidate from [Studio 11.4](../../../tests/contracts/Test-Mockups.cjs#L446-L453). Schedule one hour ahead. Set the viewed version to ver-2026-09-2 and tick at two hours. Clear the viewed version and tick at the same due time. | Viewing history left the schedule pending with **three** releases. Returning to the draft activated it with **four** releases. The worker must be independent of the page being viewed. |

## annper-admin-mockup.html

| Lines | Work | Finding and disposition |
|---|---|---|
| [1–121](../../../prototype/annper-admin-mockup.html#L1-L121) | M04 M15 | Keep responsive layout and themes. Reconcile the competing Version visibility rules at 51 and 99 with visual checks. |
| [122–162](../../../prototype/annper-admin-mockup.html#L122-L162) | M04 M13 | Preserve labelled shell, navigation, designer and dialogs as mount points. |
| [163–253](../../../prototype/annper-admin-mockup.html#L163-L253) | M03 M05 M13 | Split fixture clones, role checks, current application and page state. |
| [254–310](../../../prototype/annper-admin-mockup.html#L254-L310) | M13 M14 | Extract entity addressing, snapshots and canonicalization. Keep seed logic in fixtures. |
| [311–374](../../../prototype/annper-admin-mockup.html#L311-L374) | M13 M14 | Replace temporary global application swaps with explicit version-line inputs and review facts. |
| [375–448](../../../prototype/annper-admin-mockup.html#L375-L448) | M14 | Move structural checks to the metadata compiler with structured paths. |
| [449–537](../../../prototype/annper-admin-mockup.html#L449-L537) | M14 | Group expression, sensitive data, cache and reference checks with compiler rules. |
| [538–733](../../../prototype/annper-admin-mockup.html#L538-L733) | M14 | Return diagnostics by entity and field. Keep validation independent of selection and DOM. |
| [734–785](../../../prototype/annper-admin-mockup.html#L734-L785) | M14 | Compute semantic differences, dependencies and compatibility from immutable snapshots. |
| [786–836](../../../prototype/annper-admin-mockup.html#L786-L836) | M13 M14 | Separate capability checks, revision changes, undo, invalidation, audit and rendering. |
| [837–929](../../../prototype/annper-admin-mockup.html#L837-L929) | M13 | Replace callback mutations with typed editor operations on a draft revision. |
| [930–963](../../../prototype/annper-admin-mockup.html#L930-L963) | M13 M14 | Stage import and deletion against dependencies before replacing a draft. |
| [964–1015](../../../prototype/annper-admin-mockup.html#L964-L1015) | M13 | Keep selection and return path per application and revision. |
| [1016–1057](../../../prototype/annper-admin-mockup.html#L1016-L1057) | M14 | Bind review reasons and eligibility to the exact candidate and actor. |
| [1058–1130](../../../prototype/annper-admin-mockup.html#L1058-L1130) | M14 | Separate release, scheduling, rollback, retirement and clone from page state. |
| [1131–1147](../../../prototype/annper-admin-mockup.html#L1131-L1147) | M14 | Treat validation output as revision-specific. Drop stale results. |
| [1148–1163](../../../prototype/annper-admin-mockup.html#L1148-L1163) | M05 | Share effective application policy semantics with Workspace. Separate simulation from enforcement. |
| [1164–1274](../../../prototype/annper-admin-mockup.html#L1164-L1274) | M05 | Separate live Studio grants, two-person review and revocation from application drafts. |
| [1275–1352](../../../prototype/annper-admin-mockup.html#L1275-L1352) | M05 M13 | Route application user and permission edits through draft operations. |
| [1353–1400](../../../prototype/annper-admin-mockup.html#L1353-L1400) | M04 M13 | Render controls from field descriptors and display errors. |
| [1401–1434](../../../prototype/annper-admin-mockup.html#L1401-L1434) | M14 | Supply readiness and allowed actions. Resolve navigation as intents. |
| [1435–1511](../../../prototype/annper-admin-mockup.html#L1435-L1511) | M03 M13 | Render bounded preview through shared components with isolated inputs. |
| [1512–1555](../../../prototype/annper-admin-mockup.html#L1512-L1555) | M13 | Project side navigation, overview, application and navigation editors. |
| [1556–1624](../../../prototype/annper-admin-mockup.html#L1556-L1624) | M04 M13 | Keep designer layout and focus local. Bind editing to entity IDs. |
| [1625–1690](../../../prototype/annper-admin-mockup.html#L1625-L1690) | M05 M13 | Bind data, connection, list, report and role editors to projected properties. |
| [1691–1755](../../../prototype/annper-admin-mockup.html#L1691-L1755) | M12 M14 | Render diagnostics, impact, versions, audit and settings without evaluating policy. |
| [1756–1796](../../../prototype/annper-admin-mockup.html#L1756-L1796) | M05 M13 | Display draft application users and overrides using prepared options. |
| [1797–1855](../../../prototype/annper-admin-mockup.html#L1797-L1855) | M05 M13 | Separate live administration screens from the application catalogue. |
| [1856–1904](../../../prototype/annper-admin-mockup.html#L1856-L1904) | M04 M06 | Move theme storage and command decisions out of modal and DOM enhancement. |
| [1905–1948](../../../prototype/annper-admin-mockup.html#L1905-L1948) | M04 M13 | Project page and chrome together. Remove global model reads during rendering. |
| [1949–1980](../../../prototype/annper-admin-mockup.html#L1949-L1980) | M13 M14 | Collect raw fields and issue revision-bound validation through an application scheduler. |
| [1981–2033](../../../prototype/annper-admin-mockup.html#L1981-L2033) | M14 | Return confirmation and reasons as data. Perform release and audit outside dialogs. |
| [2034–2060](../../../prototype/annper-admin-mockup.html#L2034-L2060) | M12 M13 | Separate preview presentation from export serialization and browser download. |
| [2061–2152](../../../prototype/annper-admin-mockup.html#L2061-L2152) | M06 M13 | Route editor actions by stable keys. Resolve selected entities in the application. |
| [2153–2209](../../../prototype/annper-admin-mockup.html#L2153-L2209) | M03 M05 M13 | Replace connection simulation and direct role mutation with scoped use cases. |
| [2210–2240](../../../prototype/annper-admin-mockup.html#L2210-L2240) | M03 M04 M05 | Translate delegated events. Keep actor selection in demo wiring only. |
| [2241–2253](../../../prototype/annper-admin-mockup.html#L2241-L2253) | M12 M14 | Separate file selection, bounded read, import validation and apply. |
| [2254–2307](../../../prototype/annper-admin-mockup.html#L2254-L2307) | M04 M13 | Keep key handling and responsive pane behavior local. Route history commands to the draft. |
| [2308–2349](../../../prototype/annper-admin-mockup.html#L2308-L2349) | M06 M13 | Parse studio routes with explicit application, page and entity context. |
| [2350–2388](../../../prototype/annper-admin-mockup.html#L2350-L2388) | M03 M14 | Isolate example playback. Replace browser scheduling with independent activation. |

## annper-web-mockup.html

| Lines | Work | Finding and disposition |
|---|---|---|
| [1–84](../../../prototype/annper-web-mockup.html#L1-L84) | M04 | Keep palette, typography and focus tokens with the theme and controls. |
| [85–168](../../../prototype/annper-web-mockup.html#L85-L168) | M04 M06 | Share layout primitives. Keep navigation and tab styling in the shell. |
| [169–248](../../../prototype/annper-web-mockup.html#L169-L248) | M04 | Keep fields, selection, command groups and error presentation in controls. |
| [249–350](../../../prototype/annper-web-mockup.html#L249-L350) | M08 M11 | Keep family layout local. Derive data and selection before rendering. |
| [351–435](../../../prototype/annper-web-mockup.html#L351-L435) | M04 M12 | Keep dialog, job and message styles independent of polling. |
| [436–458](../../../prototype/annper-web-mockup.html#L436-L458) | M12 | Keep detached and print styles. Isolate window creation and output. |
| [459–476](../../../prototype/annper-web-mockup.html#L459-L476) | M03 | Exclude prototype controls and styles from production. |
| [477–565](../../../prototype/annper-web-mockup.html#L477-L565) | M04 M15 | Preserve compact, motion and print behavior against breakpoint cases. |
| [566–622](../../../prototype/annper-web-mockup.html#L566-L622) | M04 M06 | Use shell landmarks, dialogs and live regions as the mount contract. |
| [623–652](../../../prototype/annper-web-mockup.html#L623-L652) | M03 | Separate boot checks and fixture startup from view creation. |
| [653–695](../../../prototype/annper-web-mockup.html#L653-L695) | M03 M06 | Split cloned data, DOM handles, session, tabs and draft state by lifetime. |
| [696–823](../../../prototype/annper-web-mockup.html#L696-L823) | M03 M05 M10 | Isolate the stand-in. Separate reads, changes, action receipts and status queries. |
| [824–955](../../../prototype/annper-web-mockup.html#L824-L955) | M05 M10 | Move access, generated values, settlement and action rules to services. Remove callback commits. |
| [956–982](../../../prototype/annper-web-mockup.html#L956-L982) | M04 M09 | Format authorized values through presentation mapping. Keep canonical values intact. |
| [983–1026](../../../prototype/annper-web-mockup.html#L983-L1026) | M05 M08 | Replace direct list, row and formula resolution with scoped lookup and computed values. |
| [1027–1101](../../../prototype/annper-web-mockup.html#L1027-L1101) | M05 | Resolve grants, row scope and field access together on the trusted side. Avoid mutating definitions. |
| [1102–1143](../../../prototype/annper-web-mockup.html#L1102-L1143) | M06 | Separate preference transport from local display. Guard rollback by revision. |
| [1144–1324](../../../prototype/annper-web-mockup.html#L1144-L1324) | M04 | Keep focus, menus, controls and modal semantics. Return choices as data. |
| [1325–1343](../../../prototype/annper-web-mockup.html#L1325-L1343) | M06 | Require an explicit instance key. Remove active or first matching screen fallback. |
| [1344–1361](../../../prototype/annper-web-mockup.html#L1344-L1361) | M11 | Submit a complete stock patch against one master. Separate commit from repaint. |
| [1362–1453](../../../prototype/annper-web-mockup.html#L1362-L1453) | M04 M06 | Translate elements into command keys. Supply availability and reasons in the view model. |
| [1454–1580](../../../prototype/annper-web-mockup.html#L1454-L1580) | M06 | Separate chrome from connection recovery, recents, links and navigation state. |
| [1581–1620](../../../prototype/annper-web-mockup.html#L1581-L1620) | M06 | Parse and allowlist routes outside views. Own history through a browser adapter. |
| [1621–1752](../../../prototype/annper-web-mockup.html#L1621-L1752) | M06 M09 | Drive switch, dirty guard and tab close through explicit decisions. |
| [1753–1798](../../../prototype/annper-web-mockup.html#L1753-L1798) | M07 | Stage reads before applying instance, generation and sequence guards. |
| [1799–1924](../../../prototype/annper-web-mockup.html#L1799-L1924) | M07 M10 | Separate conflict and pending operation transitions from display and focus restoration. |
| [1925–2017](../../../prototype/annper-web-mockup.html#L1925-L2017) | M09 | Extract typed codecs, validation, equality and defaults. Keep raw input and errors distinct. |
| [2018–2095](../../../prototype/annper-web-mockup.html#L2018-L2095) | M10 | Replace retained hooks with operation data and explicit outcome transitions. |
| [2096–2179](../../../prototype/annper-web-mockup.html#L2096-L2179) | M08 | Move filtering, order and aggregation to the authorized query. Project headers and labels. |
| [2180–2227](../../../prototype/annper-web-mockup.html#L2180-L2227) | M07 M08 | Separate grid request, keyed selection, row projection and table markup. |
| [2228–2322](../../../prototype/annper-web-mockup.html#L2228-L2322) | M09 M10 | Make row editing a draft workflow with a dialog view and receipt handling. |
| [2323–2395](../../../prototype/annper-web-mockup.html#L2323-L2395) | M07 M09 | Give record navigation and saves an instance-bound original and draft. |
| [2396–2428](../../../prototype/annper-web-mockup.html#L2396-L2428) | M09 M10 | Model delete confirmation and versioned submission outside the dialog. |
| [2429–2515](../../../prototype/annper-web-mockup.html#L2429-L2515) | M11 | Keep line input controlled by draft state. Remove DOM scans, rule skips and deferred commits. |
| [2516–2578](../../../prototype/annper-web-mockup.html#L2516-L2578) | M10 M11 | Separate confirmation, progress, cancellation, reconciliation and action display. |
| [2579–2629](../../../prototype/annper-web-mockup.html#L2579-L2629) | M07 M11 | Scope detail queries by selection. Keep tree keyboard behavior in the view. |
| [2630–2708](../../../prototype/annper-web-mockup.html#L2630-L2708) | M11 | Validate an atomic assignment delta. Use keyed selection for both lists. |
| [2709–2746](../../../prototype/annper-web-mockup.html#L2709-L2746) | M11 | Use a single authorized series for the chart and accessible table. |
| [2747–2801](../../../prototype/annper-web-mockup.html#L2747-L2801) | M07 M08 | Scope lookup requests and subscreen return targets to the originating field. |
| [2802–2845](../../../prototype/annper-web-mockup.html#L2802-L2845) | M06 M08 | Separate layout editing from preference persistence and data selection. |
| [2846–2885](../../../prototype/annper-web-mockup.html#L2846-L2885) | M07 | Inject refresh scheduling. Coalesce and dispose according to lifecycle. |
| [2886–2951](../../../prototype/annper-web-mockup.html#L2886-L2951) | M12 | Replace local spreadsheet creation, object URLs and simulated jobs with report and download ports. |
| [2952–2987](../../../prototype/annper-web-mockup.html#L2952-L2987) | M12 | Separate approved print projection from browser print behavior. |
| [2988–3044](../../../prototype/annper-web-mockup.html#L2988-L3044) | M06 M12 | Own delivery, deduplication, expiry and session effects outside message rendering. |
| [3045–3079](../../../prototype/annper-web-mockup.html#L3045-L3079) | M05 M12 | Project redacted diagnostics and permitted support actions only. |
| [3080–3161](../../../prototype/annper-web-mockup.html#L3080-L3161) | M06 | Move detach, route sync and window lifetime to browser adapters. |
| [3162–3191](../../../prototype/annper-web-mockup.html#L3162-L3191) | M06 M10 | End the session centrally. Clear projections and preserve server reconciliation. |
| [3192–3262](../../../prototype/annper-web-mockup.html#L3192-L3262) | M06 | Register command handlers by key in the application. Check activeGrid callers before pruning. |
| [3263–3334](../../../prototype/annper-web-mockup.html#L3263-L3334) | M06 M08 | Dispatch selection and navigation by stable keys through the shell. |
| [3335–3391](../../../prototype/annper-web-mockup.html#L3335-L3391) | M08 M11 | Split filter and tree requests from widgets. |
| [3392–3446](../../../prototype/annper-web-mockup.html#L3392-L3446) | M10 | Reconcile against the original operation. Resolve conflicts through explicit choices. |
| [3447–3577](../../../prototype/annper-web-mockup.html#L3447-L3577) | M03 | Keep failure controls, actor simulation and playback in the demo composition. |
| [3578–3632](../../../prototype/annper-web-mockup.html#L3578-L3632) | M04 M06 | Keep viewport, focus and theme painting local. Persist settings outside views. |
| [3633–3696](../../../prototype/annper-web-mockup.html#L3633-L3696) | M06 M09 | Replace delegated mutations with typed events and raw input deltas. |
| [3697–3829](../../../prototype/annper-web-mockup.html#L3697-L3829) | M04 M06 | Translate keyboard and pointer input locally. Clean up document and splitter listeners. |
| [3830–3860](../../../prototype/annper-web-mockup.html#L3830-L3860) | M03 M06 | Render startup and failure as states supplied by the bootstrap controller. |
| [3861–3920](../../../prototype/annper-web-mockup.html#L3861-L3920) | M03 M05 | Confine URL simulation, support switches and demo startup to fixture wiring. |

## Test-Mockups.cjs

| Lines | Work | Finding and disposition |
|---|---|---|
| [1–99](../../../tests/contracts/Test-Mockups.cjs#L1-L99) | M02 | Replace indentation-based extraction and inline script assumptions with public entry contracts. |
| [100–125](../../../tests/contracts/Test-Mockups.cjs#L100-L125) | M01 M03 | Preserve pure configuration, cross-file consistency and approved change checks. |
| [126–198](../../../tests/contracts/Test-Mockups.cjs#L126-L198) | M02 M14 | Test validation, reviews, snapshot identity and reversal through release operations. |
| [199–289](../../../tests/contracts/Test-Mockups.cjs#L199-L289) | M02 M13 | Keep typed preview, editor, import and undo expectations through public operations. |
| [290–410](../../../tests/contracts/Test-Mockups.cjs#L290-L410) | M02 M03 M14 | Retain catalogue consistency, capability and forbidden content checks. |
| [411–457](../../../tests/contracts/Test-Mockups.cjs#L411-L457) | M02 M14 | Validate connection references, providers and stable targets without executing authored input. |
| [458–547](../../../tests/contracts/Test-Mockups.cjs#L458-L547) | M02 M14 | Exercise lifecycle, warnings, review eligibility, rollback and scheduling off-page. |
| [548–647](../../../tests/contracts/Test-Mockups.cjs#L548-L647) | M02 M14 | Run malformed definition and compiler examples against a headless validator. |
| [648–724](../../../tests/contracts/Test-Mockups.cjs#L648-L724) | M02 M14 | Compare impact, compatibility and parameter resolution on immutable snapshots. |
| [725–844](../../../tests/contracts/Test-Mockups.cjs#L725-L844) | M02 M13 | Keep dependency deletion, navigation, audit, encoding, preview and history assertions. |
| [845–868](../../../tests/contracts/Test-Mockups.cjs#L845-L868) | M02 M04 | Keep semantic UI assertions. Replace source shape checks where browser behavior suffices. |
| [869–893](../../../tests/contracts/Test-Mockups.cjs#L869-L893) | M02 M14 | Test identical validation and altered review rules separately. |
| [894–1011](../../../tests/contracts/Test-Mockups.cjs#L894-L1011) | M02 M05 M14 | Preserve application isolation through seed, release and schedule changes. |
| [1012–1224](../../../tests/contracts/Test-Mockups.cjs#L1012-L1224) | M02 M05 | Separate published permissions, user edits and effective access from the view. |
| [1225–1282](../../../tests/contracts/Test-Mockups.cjs#L1225-L1282) | M02 M13 | Test catalogue and menu structure with lifecycle operations. |
| [1283–1475](../../../tests/contracts/Test-Mockups.cjs#L1283-L1475) | M02 M05 | Prove live grants, independent review, capability checks and revocation. |
| [1476–1505](../../../tests/contracts/Test-Mockups.cjs#L1476-L1505) | M02 M11 | Retire direct stock helper setup after equivalent atomic batch cases pass. |
| [1506–1585](../../../tests/contracts/Test-Mockups.cjs#L1506-L1585) | M02 M03 | Test runtime identifiers, fields and lists through the definition contract. |
| [1586–1640](../../../tests/contracts/Test-Mockups.cjs#L1586-L1640) | M02 M05 M06 | Keep access and safe route restoration cases distinct. |
| [1641–1652](../../../tests/contracts/Test-Mockups.cjs#L1641-L1652) | M02 M09 | Check typed field problems separately from display. |
| [1653–1687](../../../tests/contracts/Test-Mockups.cjs#L1653-L1687) | M02 M12 | Check workbook content and message delivery through their own ports. |
| [1688–1749](../../../tests/contracts/Test-Mockups.cjs#L1688-L1749) | M02 M15 | Separate shared sample consistency checks from production publication proof. |
| [1750–1835](../../../tests/contracts/Test-Mockups.cjs#L1750-L1835) | M02 M09 M10 | Keep service cases and extend them with duplicate targets, independent settlement and action deduplication. |
| [1836–1849](../../../tests/contracts/Test-Mockups.cjs#L1836-L1849) | M02 M07 M10 | Retain the late completion test through explicit ports. |

## Supporting files

| File and lines | Work | Finding and disposition |
|---|---|---|
| [Start-Annper-Demo.cmd 1–14](../../../Start-Annper-Demo.cmd#L1-L14) | M03 M15 | Keep the demo launcher outside the production runtime. |
| [annper-demo.html 1–123](../../../prototype/annper-demo.html#L1-L123) | M03 | Keep player shell, iframe and transcript separate from application views. |
| [studio-fixtures.js 1–213](../../../prototype/config/studio-fixtures.js#L1-L213) | M03 M05 | Deployment grants, object catalogue, warnings and bounded preview data belong to test adapters. |
| [studio-metadata.js 1–475](../../../prototype/config/studio-metadata.js#L1-L475) | M03 M14 | Treat Operations, Risk and platform settings as compiler inputs and cross-application fixtures. |
| [workspace-sample.js 1–369](../../../prototype/config/workspace-sample.js#L1-L369) | M03 M05 | Separate display examples, simulated authority, definitions, lists, source rows and actions. Expose projections only. |
| [demo-actions.js 1–201](../../../prototype/demo-actions.js#L1-L201) | M03 | Retain the fixed demonstration protocol and UI actions only in the reference player. |
| [demo-player.js 1–250](../../../prototype/demo-player.js#L1-L250) | M03 | Keep timing, messaging, cues, transcript and cleanup outside application logic. |
| [index.html 1–212](../2026-12-19-usability/index.html#L1-L212) | M15 | Preserve historical usability evidence as a static comparison. |
| [Build-ControlledArtifacts.ps1 1–272](../../../scripts/documentation/Build-ControlledArtifacts.ps1#L1-L272) | M01 | Keep generation independent. Avoid introducing working documents into the controlled set. |
| [Test-Documentation.ps1 1–293](../../../scripts/documentation/Test-Documentation.ps1#L1-L293) | M01 | Check links, tables, register and traceability in the established workflow. |
| [mockup-baseline.json 1–7](../../../tests/fixtures/mockup-baseline.json#L1-L7) | M01 | Retain configuration fingerprints. Investigate differences before any baseline update. |
| [browser.cjs 1–420](../../../tests/browser/browser.cjs#L1-L420) | M15 | Keep browser transport, isolated profiles and cleanup test-only. |
| [fixture.html 1–86](../../../tests/browser/harness/fixture.html#L1-L86) | M15 | Keep controlled browser behaviors in the harness fixture. |
| [harness.cjs 1–188](../../../tests/browser/harness/harness.cjs#L1-L188) | M15 | Preserve independent checks of input, storage, navigation and popup observation. |
| [10-workspace-start.cjs 1–216](../../../tests/browser/journeys/10-workspace-start.cjs#L1-L216) | M06 M15 | Check startup, navigation and preferences across reloads. |
| [15-workspace-finding.cjs 1–251](../../../tests/browser/journeys/15-workspace-finding.cjs#L1-L251) | M06 M15 | Keep keyboard discovery and command routing checks. |
| [20-workspace-orders.cjs 1–241](../../../tests/browser/journeys/20-workspace-orders.cjs#L1-L241) | M08 M09 | Preserve displayed criteria, edit and order workflow assertions. |
| [22-workspace-orders-depth.cjs 1–390](../../../tests/browser/journeys/22-workspace-orders-depth.cjs#L1-L390) | M08 M12 | Keep deep grid, paging and output checks. Add server result comparisons. |
| [25-workspace-orders-changes.cjs 1–204](../../../tests/browser/journeys/25-workspace-orders-changes.cjs#L1-L204) | M02 M03 | Preserve configuration mutation cases when changing the loading boundary. |
| [30-workspace-records.cjs 1–143](../../../tests/browser/journeys/30-workspace-records.cjs#L1-L143) | M09 M11 | Retain field and stock behavior. Add independent instance checks. |
| [35-workspace-records-contention.cjs 1–326](../../../tests/browser/journeys/35-workspace-records-contention.cjs#L1-L326) | M10 M11 | Extend contention cases to delayed multi-line settlement and concurrent sessions. |
| [40-workspace-actions.cjs 1–132](../../../tests/browser/journeys/40-workspace-actions.cjs#L1-L132) | M10 M11 | Verify action progress, cancellation and chart values. |
| [50-workspace-risk.cjs 1–113](../../../tests/browser/journeys/50-workspace-risk.cjs#L1-L113) | M05 M11 | Keep the second application and policy isolation cases. |
| [60-workspace-windows.cjs 1–164](../../../tests/browser/journeys/60-workspace-windows.cjs#L1-L164) | M06 M07 | Retain opener, detached instance and dirty state tests. |
| [70-workspace-interruptions.cjs 1–196](../../../tests/browser/journeys/70-workspace-interruptions.cjs#L1-L196) | M07 M10 | Inject interruptions through fixtures and assert visible recovery. |
| [80-studio.cjs 1–483](../../../tests/browser/journeys/80-studio.cjs#L1-L483) | M05 M14 | Preserve Studio access, validation and lifecycle journeys. |
| [85-studio-authoring.cjs 1–624](../../../tests/browser/journeys/85-studio-authoring.cjs#L1-L624) | M13 M14 | Keep authoring and dependency cases. Add revision and isolation cases. |
| [90-together.cjs 1–48](../../../tests/browser/journeys/90-together.cjs#L1-L48) | M15 | Keep coexistence evidence. Add separate proof that an activated version reaches Workspace. |
| [95-usability.cjs 1–111](../../../tests/browser/journeys/95-usability.cjs#L1-L111) | M04 M15 | Compare real layout, names, commands and focus before and after extraction. |
| [96-live-demo.cjs 1–353](../../../tests/browser/journeys/96-live-demo.cjs#L1-L353) | M03 M15 | Drive public controls in the walkthrough. Keep annotations external. |
| [97-demo.cjs 1–133](../../../tests/browser/journeys/97-demo.cjs#L1-L133) | M03 M15 | Verify the separate reference player and transcript. |
| [locate.cjs 1–290](../../../tests/browser/locate.cjs#L1-L290) | M02 M15 | Keep semantic browser queries independent of internal module names. |
| [run.cjs 1–185](../../../tests/browser/run.cjs#L1-L185) | M02 M15 | Verify copied fixtures include extracted dependencies and the runner reports failures. |
| [annotations.cjs 1–148](../../../tests/browser/support/annotations.cjs#L1-L148) | M03 | Keep overlay and controls in the isolated demonstration environment. |
| [guide.cjs 1–137](../../../tests/browser/support/guide.cjs#L1-L137) | M03 | Preserve rendered-control observation and actual input. |
| [studio-topics.cjs 1–122](../../../tests/browser/support/studio-topics.cjs#L1-L122) | M03 M13 | Keep actor scenarios and guide steps as browser consumers. |
| [studio.cjs 1–70](../../../tests/browser/support/studio.cjs#L1-L70) | M03 M13 | Retain common steps against labelled Studio controls. |
| [workspace-topics.cjs 1–153](../../../tests/browser/support/workspace-topics.cjs#L1-L153) | M03 M06 | Exercise the public shell including compact layouts. |
| [workspace.cjs 1–49](../../../tests/browser/support/workspace.cjs#L1-L49) | M03 M10 | Confine failure injection to the test entry point and observe outcomes. |

## Functions to inspect during extraction

A separate triage pass flagged 63 named declarations inside the two application wrappers. It searched each full declaration, including nested callbacks, for both a DOM term and a shared-data term. This catches renderers that read ambient data and some workflows that manipulate the DOM. It can match text or a local variable and misses aliases, indirect calls and delegated handlers. Use the primary ranges as the migration scope. For example the stock commit callback and scheduler need work even though they do not appear below.

- DOM terms were `document`, `innerHTML`, `textContent`, `querySelector`, `classList`, `activeElement` and `setAttribute`.
- Data terms were `state`, `db`, `source`, `session`, `api`, `model`, `administration`, `fixtures`, `metadata` and `prefs`.

**annper-admin-mockup.html** · 27 of 232 declarations

[`resolveGate` 1417–1423](../../../prototype/annper-admin-mockup.html#L1417-L1423), [`renderSide` 1512–1515](../../../prototype/annper-admin-mockup.html#L1512-L1515), [`renderOverview` 1529–1535](../../../prototype/annper-admin-mockup.html#L1529-L1535), [`renderApplication` 1536–1539](../../../prototype/annper-admin-mockup.html#L1536-L1539), [`renderNavigation` 1540–1547](../../../prototype/annper-admin-mockup.html#L1540-L1547), [`showDesignerPane` 1556–1579](../../../prototype/annper-admin-mockup.html#L1556-L1579), [`renderScreens` 1580–1594](../../../prototype/annper-admin-mockup.html#L1580-L1594), [`renderDataClasses` 1625–1631](../../../prototype/annper-admin-mockup.html#L1625-L1631), [`renderConnections` 1650–1658](../../../prototype/annper-admin-mockup.html#L1650-L1658), [`renderValues` 1659–1665](../../../prototype/annper-admin-mockup.html#L1659-L1665), [`renderReports` 1666–1673](../../../prototype/annper-admin-mockup.html#L1666-L1673), [`renderApplicationRoles` 1674–1690](../../../prototype/annper-admin-mockup.html#L1674-L1690), [`renderValidation` 1691–1695](../../../prototype/annper-admin-mockup.html#L1691-L1695), [`renderImpact` 1710–1716](../../../prototype/annper-admin-mockup.html#L1710-L1716), [`renderVersions` 1717–1736](../../../prototype/annper-admin-mockup.html#L1717-L1736), [`renderAudit` 1745–1747](../../../prototype/annper-admin-mockup.html#L1745-L1747), [`renderSystem` 1748–1754](../../../prototype/annper-admin-mockup.html#L1748-L1754), [`renderApplicationUsers` 1756–1765](../../../prototype/annper-admin-mockup.html#L1756-L1765), [`userOverrideDialog` 1788–1795](../../../prototype/annper-admin-mockup.html#L1788-L1795), [`renderStudioUsers` 1797–1812](../../../prototype/annper-admin-mockup.html#L1797-L1812), [`renderStudioRoles` 1835–1841](../../../prototype/annper-admin-mockup.html#L1835-L1841), [`renderAllApplications` 1843–1853](../../../prototype/annper-admin-mockup.html#L1843-L1853), [`updateChrome` 1907–1921](../../../prototype/annper-admin-mockup.html#L1907-L1921), [`render` 1933–1948](../../../prototype/annper-admin-mockup.html#L1933-L1948), [`publish` 1981–1999](../../../prototype/annper-admin-mockup.html#L1981-L1999), [`rollbackTo` 2000–2021](../../../prototype/annper-admin-mockup.html#L2000-L2021), [`playExample` 2351–2374](../../../prototype/annper-admin-mockup.html#L2351-L2374).

**annper-web-mockup.html** · 36 of 225 declarations

[`closeDialog` 1241–1255](../../../prototype/annper-web-mockup.html#L1241-L1255), [`renderAppPicker` 1457–1465](../../../prototype/annper-web-mockup.html#L1457-L1465), [`renderGlobalCommands` 1467–1479](../../../prototype/annper-web-mockup.html#L1467-L1479), [`renderConnection` 1480–1490](../../../prototype/annper-web-mockup.html#L1480-L1490), [`connectionLost` 1491–1499](../../../prototype/annper-web-mockup.html#L1491-L1499), [`renderNav` 1511–1533](../../../prototype/annper-web-mockup.html#L1511-L1533), [`renderTabs` 1544–1551](../../../prototype/annper-web-mockup.html#L1544-L1551), [`renderStatus` 1552–1555](../../../prototype/annper-web-mockup.html#L1552-L1555), [`renderShell` 1556–1562](../../../prototype/annper-web-mockup.html#L1556-L1562), [`refreshChrome` 1568–1576](../../../prototype/annper-web-mockup.html#L1568-L1576), [`syncRoute` 1597–1605](../../../prototype/annper-web-mockup.html#L1597-L1605), [`closeTab` 1670–1681](../../../prototype/annper-web-mockup.html#L1670-L1681), [`renderScreen` 1876–1885](../../../prototype/annper-web-mockup.html#L1876-L1885), [`renderScreenAround` 1888–1912](../../../prototype/annper-web-mockup.html#L1888-L1912), [`paintRowDialog` 2233–2238](../../../prototype/annper-web-mockup.html#L2233-L2238), [`submitRow` 2263–2305](../../../prototype/annper-web-mockup.html#L2263-L2305), [`saveRecord` 2350–2381](../../../prototype/annper-web-mockup.html#L2350-L2381), [`paintAction` 2534–2540](../../../prototype/annper-web-mockup.html#L2534-L2540), [`runAction` 2541–2574](../../../prototype/annper-web-mockup.html#L2541-L2574), [`openLookup` 2757–2783](../../../prototype/annper-web-mockup.html#L2757-L2783), [`openSubscreen` 2785–2801](../../../prototype/annper-web-mockup.html#L2785-L2801), [`openCustomise` 2802–2840](../../../prototype/annper-web-mockup.html#L2802-L2840), [`autoRefreshState` 2846–2859](../../../prototype/annper-web-mockup.html#L2846-L2859), [`autoRefreshTick` 2869–2880](../../../prototype/annper-web-mockup.html#L2869-L2880), [`renderJobs` 2909–2918](../../../prototype/annper-web-mockup.html#L2909-L2918), [`openPrintDocument` 2952–2976](../../../prototype/annper-web-mockup.html#L2952-L2976), [`openDiagnostics` 3067–3072](../../../prototype/annper-web-mockup.html#L3067-L3072), [`endSession` 3167–3186](../../../prototype/annper-web-mockup.html#L3167-L3186), [`openPrototypeTools` 3466–3514](../../../prototype/annper-web-mockup.html#L3466-L3514), [`protoAutoplay` 3516–3576](../../../prototype/annper-web-mockup.html#L3516-L3576), [`applyTheme` 3583–3587](../../../prototype/annper-web-mockup.html#L3583-L3587), [`applyNavPrefs` 3589–3602](../../../prototype/annper-web-mockup.html#L3589-L3602), [`setNavWidth` 3603–3609](../../../prototype/annper-web-mockup.html#L3603-L3609), [`mobileState` 3610–3622](../../../prototype/annper-web-mockup.html#L3610-L3622), [`startupFailed` 3833–3845](../../../prototype/annper-web-mockup.html#L3833-L3845), [`start` 3868–3915](../../../prototype/annper-web-mockup.html#L3868-L3915).

## Snapshot inventory

For each UTF-8 file replace CRLF with LF, retain the terminal newline for hashing and compare the first 16 hexadecimal digits of SHA-256. Count lines after stripping one terminal LF and splitting on LF. The function column counts JavaScript declarations, expressions and arrow functions, including anonymous callbacks. Zero also applies to non-JavaScript files. Recheck changed files against their new ranges before using these references for a move.

| File | Lines | JS functions | SHA-256 prefix |
|---|---:|---:|---|
| [Start-Annper-Demo.cmd](../../../Start-Annper-Demo.cmd) | 14 | 0 | `e3277c494cb53a99` |
| [prototype/annper-admin-mockup.html](../../../prototype/annper-admin-mockup.html) | 2388 | 1022 | `17a3fecdaffe5d3b` |
| [prototype/annper-demo.html](../../../prototype/annper-demo.html) | 123 | 0 | `7bd8a07b77b80763` |
| [prototype/annper-web-mockup.html](../../../prototype/annper-web-mockup.html) | 3920 | 923 | `95cd07d6f0043da4` |
| [prototype/config/studio-fixtures.js](../../../prototype/config/studio-fixtures.js) | 213 | 0 | `51d8ca6897c20fa4` |
| [prototype/config/studio-metadata.js](../../../prototype/config/studio-metadata.js) | 475 | 0 | `de9f3ee93c70e498` |
| [prototype/config/workspace-sample.js](../../../prototype/config/workspace-sample.js) | 369 | 0 | `8640a6eb38a1b8d1` |
| [prototype/demo-actions.js](../../../prototype/demo-actions.js) | 201 | 33 | `4675c84f41bf7c05` |
| [prototype/demo-player.js](../../../prototype/demo-player.js) | 250 | 31 | `663f6cad4aee46ec` |
| [docs/reviews/2026-12-19-usability/index.html](../2026-12-19-usability/index.html) | 212 | 0 | `6f103b7a48ae37dc` |
| [scripts/documentation/Build-ControlledArtifacts.ps1](../../../scripts/documentation/Build-ControlledArtifacts.ps1) | 272 | 0 | `20e2251818596839` |
| [scripts/documentation/Test-Documentation.ps1](../../../scripts/documentation/Test-Documentation.ps1) | 293 | 0 | `134fe9e1c9432d89` |
| [tests/contracts/Test-Mockups.cjs](../../../tests/contracts/Test-Mockups.cjs) | 1849 | 393 | `63b7264a3e36af12` |
| [tests/fixtures/mockup-baseline.json](../../../tests/fixtures/mockup-baseline.json) | 7 | 0 | `eca640bed1a04453` |
| [tests/browser/browser.cjs](../../../tests/browser/browser.cjs) | 420 | 92 | `3978445167492f98` |
| [tests/browser/harness/fixture.html](../../../tests/browser/harness/fixture.html) | 86 | 22 | `28603005a3da4b6b` |
| [tests/browser/harness/harness.cjs](../../../tests/browser/harness/harness.cjs) | 188 | 40 | `bcb1b0e3da608b29` |
| [tests/browser/journeys/10-workspace-start.cjs](../../../tests/browser/journeys/10-workspace-start.cjs) | 216 | 45 | `629327c532a50705` |
| [tests/browser/journeys/15-workspace-finding.cjs](../../../tests/browser/journeys/15-workspace-finding.cjs) | 251 | 23 | `ae537e1f8c256857` |
| [tests/browser/journeys/20-workspace-orders.cjs](../../../tests/browser/journeys/20-workspace-orders.cjs) | 241 | 26 | `3697af15ea424840` |
| [tests/browser/journeys/22-workspace-orders-depth.cjs](../../../tests/browser/journeys/22-workspace-orders-depth.cjs) | 390 | 33 | `aa3a3444b59ee0ca` |
| [tests/browser/journeys/25-workspace-orders-changes.cjs](../../../tests/browser/journeys/25-workspace-orders-changes.cjs) | 204 | 50 | `ca5368787c47e277` |
| [tests/browser/journeys/30-workspace-records.cjs](../../../tests/browser/journeys/30-workspace-records.cjs) | 143 | 12 | `562bac1fb3686bea` |
| [tests/browser/journeys/35-workspace-records-contention.cjs](../../../tests/browser/journeys/35-workspace-records-contention.cjs) | 326 | 22 | `7bd25ecbd5906804` |
| [tests/browser/journeys/40-workspace-actions.cjs](../../../tests/browser/journeys/40-workspace-actions.cjs) | 132 | 22 | `02bc9ab460594861` |
| [tests/browser/journeys/50-workspace-risk.cjs](../../../tests/browser/journeys/50-workspace-risk.cjs) | 113 | 12 | `bfc7d8b2dc13e00e` |
| [tests/browser/journeys/60-workspace-windows.cjs](../../../tests/browser/journeys/60-workspace-windows.cjs) | 164 | 15 | `54841bf0ee0722d6` |
| [tests/browser/journeys/70-workspace-interruptions.cjs](../../../tests/browser/journeys/70-workspace-interruptions.cjs) | 196 | 21 | `46249d23c04c38c8` |
| [tests/browser/journeys/80-studio.cjs](../../../tests/browser/journeys/80-studio.cjs) | 483 | 44 | `1495d9e0c81745ed` |
| [tests/browser/journeys/85-studio-authoring.cjs](../../../tests/browser/journeys/85-studio-authoring.cjs) | 624 | 59 | `0291173c9eeaef57` |
| [tests/browser/journeys/90-together.cjs](../../../tests/browser/journeys/90-together.cjs) | 48 | 6 | `72a3c6277e8d35e2` |
| [tests/browser/journeys/95-usability.cjs](../../../tests/browser/journeys/95-usability.cjs) | 111 | 11 | `54fd3bd1bcf22aef` |
| [tests/browser/journeys/96-live-demo.cjs](../../../tests/browser/journeys/96-live-demo.cjs) | 353 | 58 | `d99262b8f76a92b2` |
| [tests/browser/journeys/97-demo.cjs](../../../tests/browser/journeys/97-demo.cjs) | 133 | 18 | `4b3e29699beff487` |
| [tests/browser/locate.cjs](../../../tests/browser/locate.cjs) | 290 | 62 | `4d3c0b89ce6cf023` |
| [tests/browser/run.cjs](../../../tests/browser/run.cjs) | 185 | 36 | `28aea9d8a3da4f30` |
| [tests/browser/support/annotations.cjs](../../../tests/browser/support/annotations.cjs) | 148 | 27 | `3d2c182316a53555` |
| [tests/browser/support/guide.cjs](../../../tests/browser/support/guide.cjs) | 137 | 11 | `0e9d55bb35070520` |
| [tests/browser/support/studio-topics.cjs](../../../tests/browser/support/studio-topics.cjs) | 122 | 17 | `5300c48ca9634984` |
| [tests/browser/support/studio.cjs](../../../tests/browser/support/studio.cjs) | 70 | 17 | `925ea1c149844c03` |
| [tests/browser/support/workspace-topics.cjs](../../../tests/browser/support/workspace-topics.cjs) | 153 | 29 | `61cb5f0d8c5809fc` |
| [tests/browser/support/workspace.cjs](../../../tests/browser/support/workspace.cjs) | 49 | 8 | `548dd84212bf0480` |
