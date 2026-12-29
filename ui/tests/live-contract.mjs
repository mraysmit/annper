// WebServerIT supplies the loopback address of the packaged host and the Maven-installed Node runtime.
import assert from 'node:assert/strict'
import { getSession, validateValues } from '../client/index.ts'

globalThis.location = new URL(process.argv[2])
const anonymous = await getSession()
assert.equal(anonymous.ok, false)
assert.equal(anonymous.problem.status, 401)
assert.equal(anonymous.problem.code, 'sign-in-required')
assert.equal(anonymous.problem.correlationId, anonymous.correlationId)
const values = {
  decimal: '12345678901234567890.123400',
  integer: '9007199254740993',
  date: '2024-02-29',
  instant: '2026-12-23T16:00:00.000001Z',
  text: null,
  flag: false,
}
const validated = await validateValues(values)
assert.equal(validated.ok, true)
assert.deepEqual(validated.values, values)

const invalid = await validateValues({ date: '2025-02-29' })
assert.equal(invalid.ok, false)
assert.equal(invalid.problem.status, 422)
assert.equal(invalid.problem.issues[0].path, '/date')
assert.equal(invalid.problem.correlationId, invalid.correlationId)
