// WebServerIT supplies the loopback address of the packaged host and the Maven-installed Node runtime.
import assert from 'node:assert/strict'
import { validateValues } from '../client/index.ts'

globalThis.location = new URL(process.argv[2])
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
