import { createServer } from 'node:http';
import { once } from 'node:events';
import { afterAll, beforeAll, expect, expectTypeOf, it } from 'vitest';
import { validate, type Draft } from './api';

const draft = { amount: '9007199254740993.01', orderDate: '2028-02-29' };
const problem = { field: 'amount', code: 'invalid_value' };
let origin: string;
let reply: [number, unknown, string?];
const server = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  expect(req.method).toBe('POST');
  expect(req.url).toBe('/api/v1/trial/order-values');
  expect(req.headers['content-type']).toBe('application/json');
  expect(JSON.parse(body)).toEqual(draft);
  const [status, data, mime = 'application/json'] = reply;
  if (status === 0) return res.destroy();
  res.writeHead(status, { 'Content-Type': mime });
  res.end(typeof data === 'string' ? data : JSON.stringify(data));
});

beforeAll(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing fixture port');
  origin = 'http://127.0.0.1:' + address.port;
});
afterAll(() => { server.close(); });

const send = (signal = new AbortController().signal) => validate(draft, signal, origin);

it('keeps large decimals as strings in both directions', async () => {
  expectTypeOf<Draft['amount']>().toEqualTypeOf<string>();
  reply = [200, draft, 'application/json; charset=utf-8'];
  expect(await send()).toEqual({ kind: 'valid', values: draft });
});

it('returns the field and code only on a well-formed rejection', async () => {
  reply = [422, problem];
  expect(await send()).toEqual({ kind: 'invalid', problem });
});

it.each<[number, unknown, string?]>([
  [200, { ...draft, amount: 1.25 }],
  [200, { ...draft, orderDate: '2027-02-29' }],
  [200, draft, 'text/plain'],
  [200, '{'],
  [422, { ...problem, field: 'unknown' }],
  [422, { ...problem, code: 'other' }],
  [422, { ...problem, raw: 'unsafe' }],
  [500, problem],
])('rejects malformed or unexpected response %i %j', async (status, body, mime) => {
  reply = [status, body, mime];
  expect(await send()).toEqual({ kind: 'protocol' });
});

it('distinguishes cancellation and broken transport from field errors', async () => {
  reply = [0, null];
  expect(await send()).toEqual({ kind: 'transport' });
  expect(await send(AbortSignal.abort())).toEqual({ kind: 'cancelled' });
});
