// Check the B3 fixture and release baselines without starting a service.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { catalogue as app, subjects, studio, isolation, records, queries, conflicts,
  admission, scenarios } from '../fixtures/operations-hub.mjs';

test('release contracts match the reviewed first slice and its published API', () => {
  const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
  const contracts = load('../../scripts/release/contracts.json');
  const api = load('../../server/host/src/main/openapi/openapi.json');
  assert.deepEqual(contracts, {
    api: '1.10.0', catalogue: app.version, metadataSchema: '1.1.0', compiler: '1.1.0',
    policy: '1.0.0', provider: '1.0.0', components: '1.0.0', telemetry: '1.0.0'
  });
  assert.equal(contracts.api, api.info.version);
  assert.ok(api.paths['/api/v1/values/validate'].post);
  assert.equal(api.paths['/api/v1/session'].get.operationId, 'readSession');
  assert.equal(api.paths['/api/v1/hub/layout'].get.operationId, 'hubLayout');
  assert.equal(api.paths['/api/v1/hub/operations'].get.operationId, 'hubOperations');
  assert.equal(api.paths['/api/v1/hub/{dataset}/rows'].get.operationId, 'hubRows');
  for (const path of ['/api/v1/hub/layout', '/api/v1/hub/{dataset}/rows']) {
    const read = api.paths[path].get;
    assert.ok(read.parameters.some(p => p.name === 'refresh' && p.in === 'query'));
    assert.ok(read.parameters.some(p => p.name === 'If-None-Match' && p.in === 'header'));
    assert.ok(read.responses[200].content['application/json']);
    assert.ok(read.responses[304] && !read.responses[304].content);
  }
  assert.ok(api.components.schemas.State.properties.impact);
  assert.equal(api.paths['/api/v1/hub/{dataset}/changes'].post.operationId, 'hubChanges');
  assert.ok(api.paths['/api/v1/hub/{dataset}/rows'].get.parameters.some(p => p.name === 'product'));
  assert.ok(api.paths['/api/v1/hub/{dataset}/rows'].get.parameters.some(p => p.name === 'lookup'));
  for (const field of ['grantId', 'proposalReason']) assert.ok(api.components.schemas.Grant.properties[field]);
  assert.ok(api.components.schemas.Command.properties.grantId);
  assert.equal(api.components.schemas.Batch.properties.product.type, 'string');
  assert.equal(api.paths['/api/v1/studio'].get.operationId, 'studioState');
  assert.equal(api.paths['/api/v1/studio'].post.operationId, 'studioCommand');
  assert.equal(api.paths['/api/v1/studio/preview'].post.operationId, 'previewDraft');
  assert.deepEqual(Object.keys(api.components.schemas.PreviewRequest.properties).sort(),
    ['digest', 'generation', 'revision', 'role', 'screen']);
  assert.equal(api.paths['/api/v1/studio/diagnostics'].post.operationId, 'diagnoseSave');
  assert.deepEqual(Object.keys(api.components.schemas.SaveDiagnostic.properties).sort(),
    ['acceptedAt', 'checks', 'dataset', 'delivered', 'delivery', 'durationMs', 'operation', 'outcome', 'subjectRef', 'version']);
  const filters = api.paths['/api/v1/preferences/filters/ops.daily.orders'];
  assert.equal(filters.get.operationId, 'readOrderFilters');
  assert.equal(filters.put.operationId, 'saveOrderFilters');
  assert.equal(filters.delete.operationId, 'resetOrderFilters');
  assert.equal(api.paths['/api/v1/messages'].get.operationId, 'workspaceMessages');
  assert.equal(api.paths['/api/v1/messages/{messageId}/acknowledgement'].post.operationId, 'acknowledgeMessage');
});

test('workspace preferences and acknowledgements take their identity from the current session', () => {
  const api = JSON.parse(readFileSync(new URL('../../server/host/src/main/openapi/openapi.json', import.meta.url), 'utf8'));
  const filters = api.paths['/api/v1/preferences/filters/ops.daily.orders'];
  const inbox = api.paths['/api/v1/messages'].get;
  const ack = api.paths['/api/v1/messages/{messageId}/acknowledgement'].post;
  for (const method of [filters.get, filters.put, filters.delete, inbox, ack]) {
    const names = method.parameters.map(p => p.name).sort();
    const expected = method === ack ? ['definitionVersion', 'messageId']
      : method === filters.get || method === inbox ? ['definitionVersion'] : ['definitionVersion', 'revision'];
    assert.deepEqual(names, expected);
    assert.ok(method.parameters.every(p => p.required));
  }
  const { OrderCriteria, FilterPreference } = api.components.schemas;
  assert.equal(OrderCriteria.additionalProperties, false);
  assert.deepEqual(Object.keys(OrderCriteria.properties).sort(),
    ['customer', 'from', 'hideCancelled', 'region', 'search', 'status']);
  assert.equal(OrderCriteria.properties.search.maxLength, 128);
  assert.deepEqual(FilterPreference.required.slice().sort(), ['filters', 'revision', 'stale']);
  assert.ok(FilterPreference.properties.filters.anyOf.some(item => item.type === 'null'));
});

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

// D-010 feasibility check only. Fixture codes are dataset-specific labels.
// The Java provider accepts positive long keys. Keep exact integers out of JS Number.
const prefix = { orders: 'O', customers: 'C', products: 'P', employees: 'E' };

function numericKey(dataset, code) {
  if (!Object.hasOwn(prefix, dataset) || typeof code !== 'string'
      || code[0] !== prefix[dataset] || !/^[1-9][0-9]{0,18}$/.test(code.slice(1))) {
    throw new RangeError('Invalid fixture key');
  }
  const value = BigInt(code.slice(1));
  if (value > 9223372036854775807n) throw new RangeError('Key exceeds int64');
  return value;
}

test('dataset keys and lookup bindings round-trip through positive int64 values', () => {
  assert.deepEqual(Object.keys(prefix).sort(), Object.keys(app.datasets).sort());
  for (const [dataset, rows] of Object.entries(records)) {
    const fields = app.screens[dataset]?.fields ?? {};
    for (const row of rows) {
      const id = numericKey(dataset, row.id);
      assert.equal(prefix[dataset] + id, row.id);
      for (const [name, field] of Object.entries(fields)) {
        if (field.type !== 'lookup') continue;
        const target = app.lists[field.list].dataset;
        const code = row[field.column ?? name];
        const key = numericKey(target, code);
        const matches = records[target].filter(item => numericKey(target, item.id) === key);
        assert.equal(matches.length, 1);
        assert.equal(matches[0].id, code);
        if (target === 'customers') assert.equal(matches[0].region, row.region);
      }
    }
  }
  assert.equal(numericKey('orders', 'O9223372036854775807'), 9223372036854775807n);
  for (const invalid of ['C52', '52', 'O0', 'O052', 'O-1', 'O1.0', 'O1 ', 'O9223372036854775808', null]) {
    assert.throws(() => numericKey('orders', invalid), RangeError);
  }
});

test('the confirmed EU order preserves its inactive customer, version and exact zero amount', () => {
  const order = records.orders.find(row => numericKey('orders', row.id) === 52n);
  const customerId = numericKey('customers', order.customer);
  const customer = records.customers.find(row => numericKey('customers', row.id) === customerId);
  assert.deepEqual([order.region, order.version, order.status, order.amount], ['EU', 1, 'Confirmed', '0.00']);
  assert.deepEqual([customer.id, customer.active, customer.region], ['C43', false, 'EU']);
  const choices = records.customers.filter(row => row.active && row.region === order.region);
  assert.deepEqual(choices.map(row => row.id), ['C41']);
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
