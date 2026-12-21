'use strict';
// M01. The two columns are exact observations, never patterns for exception messages.
// Replacement adapters call checkModularity(probes) with the same plain observations.
const assert = require('node:assert/strict');
const { isDeepStrictEqual } = require('node:util');

const cases = [
  ['duplicateDelete', 'M09 reject a repeated order target atomically',
    { outcome: 'committed', removed: ['ORD-1041', 'ORD-1035'] },
    { outcome: 'rejected', removed: [] }],
  ['stock', 'M11 settle the submitted inventory instance',
    { available: 222, draftA: '111', draftB: null },
    { available: 111, draftA: null, draftB: '222' }],
  ['refresh', 'M07 ignore a late grid response before updating state',
    { row: 'old', changed: ['old'] },
    { row: 'new', changed: ['new'] }],
  ['poll', 'M10 keep status reads independent of settlement',
    [8, 8, 9, 9], [8, 8, 8, 8]],
  ['action', 'M10 reuse the operation for the same action and key',
    { sameOperation: false }, { sameOperation: true }],
  ['preference', 'M06 keep the newer acknowledged preference',
    { stored: 10, rendered: 10 }, { stored: 30, rendered: 30 }],
  ['fields', 'M09 preserve exact numeric text and distinguish false from null',
    { amount: '9007199254740992', equal: true },
    { amount: '9007199254740993', equal: false }],
  ['schedule', 'M14 activate once even while viewing history',
    { history: [false, 3, true], draft: [true, 4, false] },
    { history: [true, 4, false], draft: [false, 4, false] }],
];

async function checkModularity(probes, { reference = false } = {}) {
  const failures = [];
  let known = 0;
  for (const [id, description, observed, required] of cases) {
    try {
      const result = await probes[id]();
      if (reference && isDeepStrictEqual(result, observed)) {
        known++;
        console.log('XFAIL ' + description);
      } else {
        assert.deepStrictEqual(result, required);
        assert.ok(!reference, 'Unexpected pass. Review the changed reference and retire its expected failure.');
        console.log('PASS ' + description);
      }
    } catch (error) {
      console.error('FAIL ' + description, error);
      failures.push(id);
    }
  }
  console.log(`M01 modularity: ${known} expected failures, ${failures.length} failures, ${cases.length - known - failures.length} passed.`);
  if (failures.length) throw new Error('Modularity checks failed: ' + failures.join(', '));
}

function referenceProbes(reference, order) {
  return {
    async duplicateDelete() {
      const { api, db } = reference.service();
      const before = structuredClone(db);
      const result = await api.change('orders', [
        { op: 'delete', token: 'a', key: 'ORD-1041', version: 1 },
        { op: 'delete', token: 'b', key: 'ORD-1041', version: 1 },
      ]);
      const remaining = new Set(db.orders.map(row => row.id));
      const removed = before.orders.filter(row => !remaining.has(row.id)).map(row => row.id);
      // Check all remaining rows, versions and other tables, even in the broken reference.
      before.orders = before.orders.filter(row => remaining.has(row.id));
      assert.deepStrictEqual(structuredClone(db), before);
      return { outcome: result.outcome, removed };
    },

    async stock() {
      // Stop at the real saveDetail callback before the caller reconciles its own draft.
      let submitted;
      const { state, db, screenState, saveDetail } = reference.inventory((source, changes, options) => {
        submitted = { source, changes, commit: options.commit };
        return { outcome: 'unknown', operationId: 'held', results: [] };
      });
      const row = db.stock[0], a = screenState('inventory');
      a.detailRows = [structuredClone(row)];
      a.stockDrafts[row.id] = '111';
      a.requestKey = 'stock-A';
      assert.equal(await saveDetail(state.activeTab), false);
      assert.equal(a.unknown.operationId, 'held');
      assert.equal(submitted.source, 'stock');
      assert.equal(submitted.changes[0].values.available, 111);
      state.tabs.push({ key: 'second', screenId: 'inventory' });
      state.activeTab = 'second';
      const b = screenState('second');
      b.stockDrafts[row.id] = '222';
      b.dirty = true;
      assert.equal(submitted.commit(), true);
      return {
        available: row.onHand - row.reserved,
        draftA: a.stockDrafts[row.id] ?? null,
        draftB: b.stockDrafts[row.id] ?? null,
      };
    },

    async refresh() {
      const requests = [];
      const { refresh, screen } = reference.grid(() => new Promise(resolve => requests.push(resolve)));
      const a = refresh(), b = refresh();
      assert.equal(requests.length, 2);
      requests[1]({ rows: [{ id: 'new', version: 2 }] });
      assert.equal(await b, true);
      assert.equal(screen.rows[0].id, 'new');
      requests[0]({ rows: [{ id: 'old', version: 1 }] });
      assert.equal(await a, false);
      assert.equal(screen.life, 'ready');
      return { row: screen.rows[0].id, changed: Array.from(screen.changed) };
    },

    async poll() {
      const { api, sim, db } = reference.service();
      sim.next = 'unknown';
      const receipt = await api.save('orders', order, { idempotencyKey: 'k2' });
      assert.equal(receipt.outcome, 'unknown');
      const counts = [db.orders.length];
      for (let i = 0; i < 3; i++) {
        const status = await api.status(receipt.operationId);
        assert.equal(status.operationId, receipt.operationId);
        counts.push(db.orders.length);
      }
      return counts;
    },

    async action() {
      const { api } = reference.service();
      const execute = () => api.execute('run-limit-check',
        { desk: 'LON-RATES', position: 850000, jurisdiction: 'united-kingdom', asOf: '2026-09-06' },
        { stepMs: 0, idempotencyKey: 'same-action' });
      const first = await execute(), second = await execute();
      for (const receipt of [first, second]) {
        assert.equal(receipt.outcome, 'committed');
        assert.equal(receipt.result.verdict, 'Pass');
        assert.ok(receipt.operationId);
      }
      return { sameOperation: first.operationId === second.operationId };
    },

    async preference() {
      const pending = [], prefs = new Map([['width', 10]]);
      let rendered;
      const render = () => { rendered = prefs.get('width'); };
      const { savePreference } = reference.preferences(prefs,
        () => new Promise((resolve, reject) => pending.push({ resolve, reject })));
      const a = savePreference('width', 20, render, 'Width');
      const b = savePreference('width', 30, render, 'Width');
      assert.equal(pending.length, 2);
      pending[1].resolve();
      assert.equal(await b, true);
      assert.equal(rendered, 30);
      pending[0].reject(new Error('Earlier write failed'));
      assert.equal(await a, false);
      return { stored: prefs.get('width'), rendered };
    },

    fields() {
      const { collectForm, sameValue } = reference.form();
      const input = { type: 'number', dataset: { field: 'amount' }, value: '9007199254740993' };
      const values = collectForm({ querySelectorAll: () => [input] });
      return { amount: String(values.amount), equal: sameValue(false, null) };
    },

    schedule() {
      const s = reference.studio();
      reference.validCandidate(s);
      for (const [role, actor] of [['Product', 'Priya Raman'], ['Security', 'Alex Morgan'], ['Test', 'Dana Whitlock']]) {
        s.state.actor = actor;
        s.recordApproval(role, 'Reviewed');
      }
      s.state.actor = 'Jordan Lee';
      s.state.publicationNote = 'Night release';
      const start = Date.now();
      assert.equal(s.schedulePublication(new Date(start + 3600000).toISOString()), true);
      const tick = () => [s.tickSchedule(start + 7200000), s.releaseCount(), !!s.state.schedule];
      s.state.viewVersion = 'ver-2026-09-2';
      const history = tick();
      s.state.viewVersion = null;
      const draft = tick();
      assert.equal(s.activeRelease().summary, 'Night release');
      return { history, draft };
    },
  };
}

module.exports = { checkModularity, referenceProbes };
