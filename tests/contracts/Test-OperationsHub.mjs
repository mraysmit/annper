// Check the B3 fixture contract only. These assertions do not exercise a production service.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { catalogue as app, subjects, studio, isolation, records, queries, conflicts,
  admission, scenarios } from '../fixtures/operations-hub.mjs';

test('only the reviewed two-screen application and its dependencies are declared', () => {
  assert.equal(app.version, 'ops-b3.1');
  assert.equal(app.application, 'ops');
  assert.deepEqual(app.menu, { daily: ['orders', 'customers'] });
  assert.deepEqual(Object.keys(app.screens), app.menu.daily);
  assert.equal(app.connection, 'ops-db');
  assert.deepEqual(Object.fromEntries(Object.entries(app.datasets).map(([id, d]) => [id, d.target])),
    { orders: 'orders-table', customers: 'customers-table', products: null, employees: null });
  assert.deepEqual([app.helpers, app.actions, app.reports], [[], [], []]);
  assert.equal(isolation.application, 'risk');
  assert.equal(Object.hasOwn(subjects, isolation.subject), false);
  const lists = new Set();
  for (const [id, screen] of Object.entries(app.screens)) {
    assert.equal(screen.dataset, id);
    assert(!screen.commands.some(command => ['Excel', 'Printer'].includes(command)));
    for (const field of Object.values(screen.fields)) {
      if (field.list) lists.add(field.list);
      if (field.browse) assert.ok(app.screens[field.browse]);
    }
  }
  assert.equal(lists.size, 6);
  assert.deepEqual(lists, new Set(Object.keys(app.lists)));
});

test('keys are unique and field values satisfy the proposed logical bindings', () => {
  for (const [id, dataset] of Object.entries(app.datasets)) {
    const rows = records[id];
    const keys = rows.map(row => row[dataset.key]);
    assert.ok(keys.length && keys.every(Boolean));
    assert.equal(new Set(keys).size, keys.length);
    if (!dataset.target) continue;
    for (const row of rows) {
      assert.ok(Number.isSafeInteger(row[dataset.version]) && row[dataset.version] > 0);
      for (const [name, field] of Object.entries(app.screens[id].fields)) {
        const column = field.column ?? name;
        assert.ok(Object.hasOwn(row, column), column);
        const value = row[column];
        if (value == null) {
          assert.ok(!field.required && !field.generated, name);
          continue;
        }
        if (field.type === 'boolean') assert.equal(typeof value, 'boolean');
        else assert.equal(typeof value, 'string');
        if (field.required) assert.notEqual(value, '');
        if (field.maxLength) assert.ok(value.length <= field.maxLength);
        if (field.type === 'decimal') assert.match(value, /^\d{1,17}\.\d{2}$/);
        if (field.type === 'email') assert.match(value, /^[^@\s]+@[^@\s]+\.test$/);
        if (field.type === 'date') assert.equal(new Date(value).toISOString().slice(0, 10), value);
        if (field.type === 'instant') assert.equal(new Date(value).toISOString(), value.replace(/Z$/, '.000Z'));
        if (field.type === 'code') assert.ok(app.lists[field.list].includes(value));
        if (field.type === 'lookup') {
          const list = app.lists[field.list];
          assert.ok(records[list.dataset].some(r => r[list.key] === value && r[list.display]), name);
        }
      }
    }
  }
  const retired = records.customers.find(row => !row.active);
  assert.ok(records.orders.some(row => row.customer === retired.id && !row.deleted_at));
});

test('access fixtures distinguish same-region readers, editors, denied users and Studio', () => {
  assert.equal(subjects.east.region, subjects.observer.region);
  assert.deepEqual(subjects.observer.roles, ['reader']);
  assert.deepEqual(app.roles.reader.change, []);
  assert.deepEqual(app.roles.reader.hidden, ['customers.creditLimit']);
  assert.deepEqual(app.roles.editor.change, ['orders', 'customers']);
  assert.equal(subjects.suspended.active, false);
  assert.deepEqual(subjects.unassigned.roles, []);
  assert.equal(Object.values(studio).filter(role => role === 'Platform administrator').length, 2);
  assert.equal(studio.maker, 'Configurator');
  assert.equal(studio.checker, 'Approver');
  for (const id of Object.keys(studio)) assert.ok(!Object.hasOwn(subjects, id));
  for (const role of Object.values(app.roles)) assert.deepEqual(role.read, app.menu.daily);
});

test('literal order expectations cover scoped, empty, filtered and deleted records', () => {
  assert.ok(records.orders.some(row => row.deleted_at));
  assert.ok(queries.some(query => query.expected.length === 0));
  for (const q of queries) {
    const subject = subjects[q.subject];
    assert.ok(subject.active && subject.roles.length);
    const eligible = records.orders.filter(row => !row.deleted_at && row.region === subject.region
      && (!q.status || q.status === row.status) && (!q.region || q.region === row.region));
    assert.deepEqual(eligible.map(row => row.id).sort(), q.expected);
  }
});

test('conflict fixture starts with two independent editors of the same revision', () => {
  const [first, second] = conflicts;
  assert.notEqual(first.subject, second.subject);
  assert.equal(first.id, second.id);
  const row = records.customers.find(r => r.id === first.id);
  for (const edit of conflicts) {
    assert.deepEqual(subjects[edit.subject].roles, ['editor']);
    assert.equal(edit.version, row.version);
    for (const [column, value] of Object.entries(edit.patch)) {
      assert.ok(Object.hasOwn(row, column));
      assert.notEqual(row[column], value);
    }
  }
  assert.deepEqual(conflicts.map(edit => edit.expected), ['committed', 'conflict']);
});

test('all 14 scenarios and six rejection cases point to controlled acceptance IDs', () => {
  const read = path => readFileSync(new URL('../../docs/' + path, import.meta.url), 'utf8');
  const matrix = read('generated/annper-requirements-traceability.md');
  const plan = read('IMPLEMENTATION_PLAN.md').split(/\r?\n/);
  const ids = new Set(matrix.split('|').map(cell => cell.trim()));
  assert.equal(Object.keys(scenarios).length, 14);
  for (const [number, refs] of Object.entries(scenarios)) {
    const rows = plan.filter(line => line.startsWith('| ' + number + ' · '));
    assert.equal(rows.length, 1, number);
    assert.deepEqual(rows[0].split('|')[1].match(/AT-[A-Z0-9-]+/g), refs);
    for (const ref of refs) assert.ok(ids.has(ref), ref);
  }
  assert.equal(new Set(admission.map(([name]) => name)).size, 6);
  for (const [, ref] of admission) assert.ok(ids.has(ref), ref);
});
