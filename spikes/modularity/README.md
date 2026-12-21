# Workspace and Studio boundary spike

This is the runnable experiment for [M03–M15](../../docs/IMPLEMENTATION_PLAN.md#ui-acceptance-register). The [evidence record](../../docs/reviews/2026-12-20-modularity/spike.md) describes its scope and outstanding checks. It exercises the D-001 component boundary on Node 24.11.1, TypeScript 5.9.3, browser modules and the experimental Node SQLite binding. These choices apply only to this experiment.

## Run locally

Use Node 24.11.1 with npm. From the repository root in PowerShell, run the following commands.

```powershell
Set-Location spikes/modularity
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd test
npm.cmd start
```

The server listens on a random loopback port. It prints single-use sign-in links for local test identities. Open each in a separate browser profile. Tabs sharing a profile share the session cookie. Use only synthetic data. Stop the process with Ctrl+C. Restarting issues new links and preserves the SQLite store. The initial setup publishes a sample version once using separate test identities. Subsequent changes require review.

The default catalogue exposes Order register and Customer records in `local.sqlite`. For the separate nine-screen Operations and Risk exercise run `npm.cmd start -- --expanded` using `expanded.sqlite`. Both databases, compiled modules and local captures are ignored by Git. Each automated test uses a fresh store.

1. Open the author link. In Screen designer choose Order register, change Caption and select Save caption. In Validation select Validate.
2. Open the product, security and tester links in independent profiles. In Versions & publish enter a reason and approve the same digest once per role. The access-editor identity can change application membership. A contributor cannot review that candidate.
3. Open the publisher link. In Versions & publish enter a reason, choose Publish and confirm. The same screen supports scheduling with a UTC timestamp, withdrawal and rollback when eligible.
4. Open the alex.smith link in a fresh profile. The navigation should show the changed title. Edit an order and press Ctrl+S. Check status after the independent worker settles the operation. Use More for overflow commands, including Recent operation. Open reader separately to check restricted Customer records.

## Verify

With `ANNPER_BROWSER` set to a Chrome or Edge executable, run `npm.cmd run browser`. The harness opens fresh headless profiles and saves captures under `evidence/`. The suite uses the existing browser driver and the strict M01 observations from the repository. The root reference checks still run independently.

The import checker scans the client, emitted JavaScript, server and static assets. Local assembly and test code are outside those graphs. The server serves an explicit asset list. Only the test host adds the isolated component page. All writes to business data and the receipt, audit and outbox share a single SQLite transaction. Status reads cannot advance work. The process timer invokes the worker independently of any page. A stopped process resumes due work on restart.

This experiment supplies no real sign-in provider, external database connection, Office integration or live pricing procedure. Do not expose the listener remotely or use its test identities for real users.
