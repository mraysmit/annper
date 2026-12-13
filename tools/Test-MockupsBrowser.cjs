'use strict';
// Browser suite for the two prototypes: drives the real pages in headless Chrome or Edge.
//
//   ANNPER_BROWSER=<path to chrome or msedge> node tools/Test-MockupsBrowser.cjs [--record] [--only <text>] [--headed] [--workers <n>]
//
// Without ANNPER_BROWSER the suite reports itself skipped. Tests live in tools/browser-tests/*.cjs.
// tools/mockup-baseline.json holds the recorded configuration digests, rendered-output snapshots and coverage.
// A normal run compares against it; --record rewrites it, and is for a deliberate, reviewed change only.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { Browser, coverageKey } = require('./MockupBrowser.cjs');

const root = path.resolve(__dirname, '..');
const baselineFile = path.join(__dirname, 'mockup-baseline.json');
const prototypes = {
  workspace: path.join(root, 'prototype', 'annper-web-mockup.html'),
  studio: path.join(root, 'prototype', 'annper-admin-mockup.html'),
};
const args = process.argv.slice(2);
const record = args.includes('--record');
const headed = args.includes('--headed');   // a visible browser window, to watch the tests
const workers = args.includes('--workers') ? Number(args[args.indexOf('--workers') + 1]) || 1 : 4;
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;

const executable = process.env.ANNPER_BROWSER;
if (!executable) {
  console.log('SKIPPED browser suite: set ANNPER_BROWSER to a Chrome or Edge executable to run it.');
  process.exit(0);
}
if (!fs.existsSync(executable)) { console.error('ANNPER_BROWSER does not name a file: ' + executable); process.exit(1); }

const baseline = fs.existsSync(baselineFile) ? JSON.parse(fs.readFileSync(baselineFile, 'utf8')) : { configuration: {}, snapshots: {}, coverage: {} };
const recorded = { configuration: {}, snapshots: {}, coverage: {} };

// Serialises with sorted keys, so the digest depends only on content.
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
const digest = value => crypto.createHash('sha256').update(canonical(value)).digest('hex');

const tests = [];
const test = (name, run) => tests.push({ name, run });
for (const file of fs.readdirSync(path.join(__dirname, 'browser-tests')).filter(f => f.endsWith('.cjs')).sort()) {
  require(path.join(__dirname, 'browser-tests', file))(test);
}

function compareSnapshot(key, value) {
  if (record) { recorded.snapshots[key] = value; return; }
  assert.ok(key in baseline.snapshots, `snapshot "${key}" is not in the baseline; record it with --record`);
  const expected = baseline.snapshots[key];
  if (canonical(expected) === canonical(value)) return;
  const want = JSON.stringify(expected, null, 1).split('\n'), got = JSON.stringify(value, null, 1).split('\n');
  const at = want.findIndex((line, i) => line !== got[i]);
  assert.fail(`snapshot "${key}" differs from the baseline at line ${at + 1}:\n  baseline: ${want[at]}\n  now:      ${got[at]}`);
}

function context(browser, pages) {
  const open = async (which, { route = '', query = '', width, height } = {}) => {
    const page = await browser.newPage({ width, height });
    pages.push(page);
    await page.goto(pathToFileURL(prototypes[which]).href + (query ? '?' + query : '') + route);
    if (which === 'workspace') await page.waitFor(`document.getElementById('splash').classList.contains('done')`, { message: 'Workspace did not finish starting' });
    await page.settle();
    return page;
  };
  return {
    assert,
    digest,
    workspace: options => open('workspace', options),
    studio: options => open('studio', options),
    snapshot: compareSnapshot,
    configuration: (id, value) => {
      if (record) { recorded.configuration[id] = digest(value); return; }
      assert.equal(digest(value), baseline.configuration[id], `configuration "${id}" differs from the baseline`);
    },
    allowErrors: false,
  };
}

function coverageSummary(browser) {
  const summary = {};
  for (const [which, file] of Object.entries(prototypes)) {
    const url = coverageKey(pathToFileURL(file).href), functions = [...(browser.coverage.get(url) || new Map()).values()];
    const unrun = functions.filter(f => !f.run && f.name).map(f => f.name);
    summary[which] = { functions: functions.length, run: functions.filter(f => f.run).length, unrunNamed: [...new Set(unrun)].sort() };
  }
  return summary;
}

(async () => {
  const browser = await Browser.launch(executable, { headed });
  const started = Date.now();
  let passed = 0, failed = 0;
  const queue = tests.filter(({ name }) => !only || name.includes(only)), ran = queue.length;
  // Tests run several at a time in one browser; each has its own browser context, so they share nothing.
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { name, run } = next, pages = [], t = context(browser, pages), began = Date.now();
      try {
        await run(t);
        for (const page of pages.flatMap(p => [p, ...p.popups])) {
          if (!t.allowErrors) assert.deepEqual(page.errors, [], 'uncaught page exceptions');
          assert.deepEqual(page.consoleErrors, [], 'console errors');
        }
        passed++; console.log(`PASS ${name} (${((Date.now() - began) / 1000).toFixed(1)} s)`);
      } catch (error) {
        failed++; console.log('FAIL ' + name + '\n     ' + String(error.message || error).split('\n').join('\n     '));
      } finally {
        for (const page of pages) await page.close();
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(workers, ran)) }, worker));
  const coverage = coverageSummary(browser);
  // Coverage that could not be collected is a harness fault, not a fall in coverage: say so instead of comparing zeros.
  const coverageFault = browser.coverageTakes === 0 ? 'no page gave its coverage' : browser.coverageErrors.length ? browser.coverageErrors.length + ' coverage takes failed' : '';
  if (Object.values(coverage).some(c => !c.functions)) console.log(`Coverage diagnostic: ${browser.coverageTakes} takes, ${browser.coverageEmptyTakes} empty; looked for ${Object.values(prototypes).map(f => coverageKey(pathToFileURL(f).href)).join(', ')}; scripts seen: ${[...browser.coverage.entries()].map(([u, m]) => u + ' (' + m.size + ')').join(', ') || 'none'}`);
  if (coverageFault) { failed++; console.log(`FAIL coverage could not be collected: ${coverageFault}${browser.coverageErrors.length ? ' (first: ' + browser.coverageErrors[0] + ')' : ''}`); }
  await browser.close();
  for (const [which, c] of Object.entries(coverage)) {
    console.log(`Coverage ${which}: ${c.run} of ${c.functions} functions run (${c.functions ? (100 * c.run / c.functions).toFixed(1) : 0}%); ${c.unrunNamed.length} named functions never run`);
  }
  if (!only) {
    if (record) recorded.coverage = coverage;
    else if (!coverageFault) for (const [which, c] of Object.entries(coverage)) {
      const before = baseline.coverage[which];
      // Anonymous callbacks run or not depending on timing, so the total moves by one or two between runs. The gate is
      // on named functions: each one the baseline saw run must still run.
      const lost = before ? c.unrunNamed.filter(name => !before.unrunNamed.includes(name)) : [];
      if (lost.length) { failed++; console.log(`FAIL coverage ${which}: no longer run: ${lost.join(', ')}`); }
      else if (before) console.log(`Coverage ${which}: every named function the baseline ran still runs (${c.run - before.run >= 0 ? '+' : ''}${c.run - before.run} functions in total against the baseline)`);
    }
  }
  if (record) {
    if (only || failed) { console.log('Baseline not written: --record needs a full, passing run.'); process.exitCode = 1; }
    else { fs.writeFileSync(baselineFile, JSON.stringify(recorded, null, 1) + '\n'); console.log('Baseline written to tools/mockup-baseline.json'); }
  }
  console.log(`${passed} of ${ran} browser tests passed in ${((Date.now() - started) / 1000).toFixed(1)} s with ${workers} at a time.`);
  if (failed) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
