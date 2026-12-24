// @vitest-environment node
import { expect, test } from 'vitest'
import { readValidation, type Problem, type Values } from '../client'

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
