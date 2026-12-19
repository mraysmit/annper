'use strict';
// Runs the user journeys against the two prototypes in Chrome.
//
//   ANNPER_BROWSER=<path to chrome or msedge> node tools/ui/run.cjs [--headed] [--workers <n>] [--only <text>] [--coverage] [--steps]
//
// Without ANNPER_BROWSER the run reports itself skipped. Journeys live in tools/ui/harness/*.cjs (the harness's own
// tests, run first) and tools/ui/journeys/*.cjs. Each module exports a function that declares journeys:
//
//   module.exports = ({ journey, change }) => {
//     journey('W3 Working the order register', { passes: ['first', 'return'] }, async ({ open, step, visit, clock }) => {
//       const $ = ui(await open('workspace', '#/ops/orders'));
//       await step('saves the filter', async () => { ... });
//     });
//     change('A removed grid field', { after: 'W3 Working the order register', file: 'workspace-sample.js',
//       edit: config => { ... } }, async ({ open, step }) => { ... });
//     change('No configuration', { after: ..., file: 'workspace-sample.js', remove: true }, ...);   // the file is deleted
//   };
//
// A journey is one person's session: one browser context, one window. The 'return' pass runs the journey again in the
// same session, after its pages are closed, so it starts with everything the first pass stored. A change run opens a
// copy of the prototypes with one configuration file edited, in the session its `after` journey left. Within a pass,
// a failing step ends the pass; the remaining steps are reported as not run.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { Chrome, coverageKey } = require('./browser.cjs');
const { ui } = require('./locate.cjs');

const root = path.resolve(__dirname, '..', '..');
const prototypeDir = path.join(root, 'prototype');
const PAGES = { demo: 'annper-demo.html', workspace: 'annper-web-mockup.html', studio: 'annper-admin-mockup.html', fixture: null };
const args = process.argv.slice(2);
const option = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const demo = args.includes('--demo');
const headed = demo || args.includes('--headed'), showCoverage = args.includes('--coverage'), showSteps = args.includes('--steps');
const workers = Math.max(1, Number(option('--workers')) || 4), only = option('--only');

const executable = process.env.ANNPER_BROWSER;
if (demo && !executable) throw new Error('Set ANNPER_BROWSER to Chrome or Edge, or run Start-Annper-Demo.cmd.');
if (!executable) { console.log('SKIPPED UI journeys: set ANNPER_BROWSER to a Chrome or Edge executable to run them.'); process.exit(0); }
if (!fs.existsSync(executable)) { console.error('ANNPER_BROWSER does not name a file: ' + executable); process.exit(1); }

// ---- declarations ---------------------------------------------------------------------------------------------
const journeys = [], changes = [];
const declare = file => require(file)({
  journey: (name, options, run) => journeys.push({ name, live: options.live, passes: options.passes || ['first'], run, module: file }),
  change: (name, options, run) => changes.push({ name, ...options, run, module: file }),
});
for (const dir of ['harness', 'journeys']) {
  const full = path.join(__dirname, dir);
  if (fs.existsSync(full)) fs.readdirSync(full).filter(f => f.endsWith('.cjs')).sort().forEach(f => declare(path.join(full, f)));
}
for (const c of changes) if (!journeys.some(j => j.name === c.after)) throw new Error(`Change run "${c.name}" follows unknown journey "${c.after}"`);

// ---- configuration copies -------------------------------------------------------------------------------------
// A copy of the prototype folder with one configuration file changed. Every file:// page shares one storage origin,
// so the copy sees what the session stored against the original.
function copyWithChange(change) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'annper-change-'));
  fs.cpSync(prototypeDir, dir, { recursive: true });
  const file = path.join(dir, 'config', change.file);
  if (change.remove) { fs.rmSync(file); return dir; }   // the file is missing from the folder
  const text = fs.readFileSync(file, 'utf8');
  const match = text.match(/^(window\.[A-Z_]+ = )([\s\S]*);\r?\n?$/);
  if (!match) throw new Error(`${change.file} is not one assignment of a JSON value`);
  const config = JSON.parse(match[2]);
  const edited = change.edit(config) ?? config;
  fs.writeFileSync(file, match[1] + JSON.stringify(edited, null, 2) + ';\n');
  return dir;
}

// ---- running --------------------------------------------------------------------------------------------------
const results = [];
function context(session, { visit, base, record }) {
  const pages = () => session.pages;
  const problems = () => pages().flatMap(p => [...p.errors.map(e => 'page exception: ' + e), ...p.consoleErrors.map(e => 'console error: ' + e)]);
  return {
    visit, clock: session.clock, session, ui, assert,
    // Opens a prototype (or the harness fixture, by its path) in a new tab of this session's window.
    open: async (which, route = '') => {
      const page = PAGES[which] ? pathToFileURL(path.join(base, PAGES[which])).href : pathToFileURL(which).href;
      return session.open(page + route);
    },
    // One behaviour. Page exceptions and console errors during it fail it, unless `allow` matches them.
    step: async (name, run, { allow } = {}) => {
      if (demo) console.log('Live walkthrough — ' + name);
      const before = problems().length, began = Date.now();
      try {
        await run();
        const fresh = problems().slice(before).filter(p => !(allow && allow.test(p)));
        if (fresh.length) throw new Error(fresh.join('\n'));
        record({ name, ok: true, ms: Date.now() - began });
      } catch (error) {
        record({ name, ok: false, ms: Date.now() - began, error: String(error.message || error) });
        throw Object.assign(new Error('step failed'), { stepFailed: true });
      }
    },
    // Runs an action that starts a download and returns the file's name and text.
    download: async action => { const seen = [...session.downloads.keys()]; await action(); return session.nextDownload(seen); },
  };
}

async function runPass(session, unit, visit, base) {
  const steps = [], began = Date.now();
  const entry = { journey: unit.name, visit, steps };
  results.push(entry);
  try { await unit.run(context(session, { visit, base, record: s => steps.push(s) })); }
  catch (error) { if (!error.stepFailed) steps.push({ name: '(outside any step)', ok: false, error: String(error.stack || error) }); }
  if (demo) {
    const failed = steps.find(s => !s.ok);
    const takenOver = session.chrome.disconnected || !session.live().length ||
      await session.guide?.command('state').then(s => s.stopped).catch(() => true);
    if (takenOver) console.log('Browser closed or returned to manual control.');
    else {
      await session.guide?.finish(failed?.error).catch(() => {});
      if (failed) { console.error(failed.error); process.exitCode = 1; }
      else console.log('Walkthrough complete. Close the demo window when finished.');
    }
    while (!session.chrome.disconnected && session.live().length) await new Promise(resolve => setTimeout(resolve, 250));
  }
  for (const page of session.pages.slice()) if (!page.closed) await page.close();
  entry.ms = Date.now() - began;
  return entry;
}

function report(entry) {
  const failed = entry.steps.filter(s => !s.ok), label = `${entry.journey} — ${entry.visit}`;
  console.log(`${failed.length ? 'FAIL' : 'PASS'} ${label}: ${entry.steps.filter(s => s.ok).length} of ${entry.steps.length} steps (${(entry.ms / 1000).toFixed(1)} s)`);
  if (showSteps) for (const s of entry.steps.filter(x => x.ok)) console.log(`     ✓ ${s.name} (${(s.ms / 1000).toFixed(1)} s)`);
  for (const s of failed) console.log(`     ✗ ${s.name}\n       ${s.error.split('\n').join('\n       ')}`);
}

(async () => {
  const chrome = await Chrome.launch(executable, { headed });
  const started = Date.now();
  const wanted = j => demo ? j.live : !only || j.name.includes(only) || changes.some(c => c.after === j.name && c.name.includes(only));
  const queue = journeys.filter(wanted);
  const worker = async () => {
    for (let unit = queue.shift(); unit; unit = queue.shift()) {
      const session = await chrome.session({ live: unit.live });
      session.present = demo;
      try {
        for (const visit of unit.passes) {
          const entry = await runPass(session, unit, visit, prototypeDir);
          if (!demo) report(entry);
        }
        for (const change of changes.filter(c => c.after === unit.name && (!only || unit.name.includes(only) || c.name.includes(only)))) {
          let dir;
          try { dir = copyWithChange(change); }
          catch (error) { const entry = { journey: change.name, visit: 'changed configuration', steps: [{ name: '(making the changed copy)', ok: false, error: String(error.message) }], ms: 0 }; results.push(entry); report(entry); continue; }
          try { report(await runPass(session, change, 'changed configuration', dir)); }
          finally { fs.rmSync(dir, { recursive: true, force: true }); }
        }
      } finally { await session.close(); }
    }
  };
  try { await Promise.all(Array.from({ length: Math.min(workers, Math.max(1, queue.length)) }, worker)); }
  finally { await chrome.close(); }

  if (demo) return;
  // Coverage is a report that points at untested areas, not a target.
  for (const [which, file] of Object.entries(PAGES).filter(([, f]) => f)) {
    const functions = [...(chrome.coverage.get(coverageKey(pathToFileURL(path.join(prototypeDir, file)).href)) || new Map()).values()];
    const run = functions.filter(f => f.run).length, unrun = [...new Set(functions.filter(f => !f.run && f.name).map(f => f.name))].sort();
    console.log(`Coverage ${which}: ${run} of ${functions.length} functions run` + (showCoverage && unrun.length ? `; named functions never run: ${unrun.join(', ')}` : ''));
  }
  const steps = results.flatMap(r => r.steps), failedPasses = results.filter(r => r.steps.some(s => !s.ok));
  console.log(`${results.length - failedPasses.length} of ${results.length} journey passes passed; ${steps.filter(s => s.ok).length} of ${steps.length} steps; ${((Date.now() - started) / 1000).toFixed(1)} s with ${workers} at a time.`);
  if (failedPasses.length || !results.length) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
