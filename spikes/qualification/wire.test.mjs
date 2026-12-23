import assert from 'node:assert/strict';
import { withHost } from './host.mjs';
import { test } from 'node:test';
import { records } from '../../tests/fixtures/operations-hub.mjs';

const endpoint = '/api/v1/trial/order-values';

test('Operations Hub wire qualification', { timeout: 60000 }, t => withHost(async base => {
  const request = (path, options) => fetch(base + path, { signal: AbortSignal.timeout(5000), ...options });
  const post = data => request(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data)
  });

  await t.test('readiness and machine-readable contract', async () => {
    const ready = await request('/q/health/ready');
    assert.equal(ready.status, 200);
    assert.equal((await ready.json()).status, 'UP');
    const response = await request('/q/openapi?format=json', { headers: { accept: 'application/json' } });
    assert.equal(response.status, 200);
    const spec = await response.json();
    assert.match(spec.openapi, /^3\.1\./);
    const operation = spec.paths[endpoint].post;
    assert.ok(operation.responses['200'] && operation.responses['422']);
    assert.match(operation.requestBody.content['application/json'].schema.$ref, /\/OrderValues$/);
    assert.deepEqual(new Set(spec.components.schemas.OrderValues.required), new Set(['amount', 'orderDate']));
    const fields = spec.components.schemas.OrderValues.properties;
    assert.equal(fields.amount.type, 'string');
    assert.equal(fields.orderDate.format, 'date');
  });

  await t.test('exact money and date-only values survive JSON transport', async () => {
    const examples = records.orders.map(row => ({ amount: row.amount, orderDate: row.order_date }));
    examples.push({ amount: '9007199254740993.01', orderDate: '2028-02-29' });
    for (const values of examples) {
      const reply = await post(values);
      assert.equal(reply.status, 200);
      assert.deepEqual(await reply.json(), values);
    }
  });

  await t.test('bad input produces a field problem without echoing values', async () => {
    for (const [field, value] of [
      ['amount', null], ['amount', 1.25], ['amount', ''], ['amount', '-0.01'], ['amount', '0.001'],
      ['amount', '100000000000000000.00'], ['orderDate', '2026-02-29'], ['orderDate', null],
      ['orderDate', '+10000-01-01']
    ]) {
      const reply = await post({ amount: '0.00', orderDate: '2026-11-04', [field]: value });
      assert.equal(reply.status, 422);
      assert.deepEqual(await reply.json(), { field, code: 'invalid_value' });
    }
  });
}));
