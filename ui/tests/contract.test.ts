// @vitest-environment node
import { expect, test } from 'vitest'
import { createServer } from 'node:http'
import { signOut } from '../client/signOut'
import { readSession, readValidation, type Problem, type Session, type Values } from '../client'

const correlationId = 'cf667496-6e55-4866-bdd0-bcdfa9034c74'
const problem: Problem = {
  type: 'urn:annper:problem:invalid-values',
  status: 422,
  title: 'Invalid values',
  code: 'invalid-values',
  detail: 'Correct the indicated fields.',
  outcome: 'rejected',
  retryable: false,
  correlationId,
  issues: [{ path: '/date', code: 'invalid-date', message: 'Expected a calendar date.' }],
}

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'X-Correlation-ID': correlationId,
      'Content-Type': status === 200 ? 'application/json; charset=utf-8' : 'application/problem+json',
    },
  })
}

test('sign out sends the required POST and rejects a refused logout', async () => {
  let status = 204
  const server = createServer((request, response) => {
    const valid = request.method === 'POST' && request.url === '/auth/logout' &&
      request.headers['x-annper-csrf'] === 'logout'
    response.writeHead(valid ? status : 400).end()
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address()
    if (address == null || typeof address === 'string') throw new Error('Missing loopback port')
    Object.defineProperty(globalThis, 'location', {
      value: new URL(`http://127.0.0.1:${address.port}`), configurable: true,
    })
    await signOut()
    status = 403
    await expect(signOut()).rejects.toThrow('Sign out failed')
  } finally {
    Reflect.deleteProperty(globalThis, 'location')
    server.close()
  }
})

test('accepts published display options and keeps the revision exact', async () => {
  const application = {
    id: 'ops', definitionVersion: 'b'.repeat(64), revision: '9007199254740993',
    screens: [{ id: 'orders', options: ['Refresh'] }],
  }
  const session: Session = { subject: 'east', locale: 'en-GB', applications: [application] }
  expect(await readSession(reply(session))).toStrictEqual({ ok: true, correlationId, session })
  for (const change of [{ revision: 2 }, { revision: '0' }, { definitionVersion: 'v1' },
    { connection: 'private' }, { screens: [{ id: 'orders', options: [], grants: [] }] }]) {
    await expect(readSession(reply({ ...session, applications: [{ ...application, ...change }] }))).rejects.toThrow()
  }
  await expect(readSession(reply({ ...session, roles: ['editor'] }))).rejects.toThrow()
  await expect(readSession(reply({ ...session, locale: 'broken_locale' }))).rejects.toThrow()
  await expect(readSession(reply({ ...session, applications: [] }))).rejects.toThrow()
})

test('keeps session denials distinct from malformed errors', async () => {
  const denied = { ...problem, status: 403, code: 'no-application', issues: [] }
  expect(await readSession(reply(denied, 403))).toStrictEqual({ ok: false, correlationId, problem: denied })
  await expect(readSession(reply(denied, 401))).rejects.toThrow()
})

test('preserves exact wire values and keeps missing fields absent', async () => {
  const values: Values = {
    decimal: '0.0000', integer: '-9223372036854775808', text: '', date: null, flag: false,
  }
  expect(await readValidation(reply(values))).toStrictEqual({ ok: true, correlationId, values })
})

test.each([
  { decimal: 0.1 }, { decimal: '1e4' }, { integer: 9007199254740992 },
  { integer: '9223372036854775808' }, { integer: '-9223372036854775809' },
  { date: '2025-02-29' }, { instant: '2026-12-24T08:00:00+08:00' },
  { flag: 0 }, { text: false }, { hidden: 'unexpected' }, {},
])('rejects incompatible values %j', async body => {
  await expect(readValidation(reply(body))).rejects.toThrow()
})

test('accepts a problem only when its status and correlation ID match the response', async () => {
  expect(await readValidation(reply(problem, 422))).toStrictEqual({ ok: false, correlationId, problem })
  await expect(readValidation(reply(problem, 400))).rejects.toThrow()
  await expect(readValidation(reply({ ...problem, correlationId: crypto.randomUUID() }, 422))).rejects.toThrow()
  await expect(readValidation(reply({ ...problem, issues: [{ code: 'incomplete' }] }, 422))).rejects.toThrow()
})
