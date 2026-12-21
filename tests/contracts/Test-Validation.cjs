'use strict';
// The same RT-06 examples run against any public validation implementation.
const assert = require('node:assert/strict');

function checkValidation(validate) {
  assert.deepEqual(validate([{ id: 'name', label: 'Name', type: 'text', required: true }], { name: '' }).map(p => [p.field, p.code, p.severity]), [['name', 'REQUIRED', 'error']]);
  assert.equal(validate([{ id: 'n', label: 'N', type: 'number', min: 5 }], { n: '' }).length, 0);
  assert.deepEqual(validate([{ id: 'n', label: 'N', type: 'number', min: -20, max: 20 }], { n: 25 }).map(p => p.code), ['ABOVE_MAXIMUM']);
  assert.deepEqual(validate([{ id: 'e', label: 'E', type: 'text', format: 'email' }], { e: 'nope' }).map(p => p.code), ['BAD_EMAIL']);
  assert.deepEqual(validate([{ id: 't', label: 'T', type: 'text', maxLength: 3 }], { t: 'abcd' }).map(p => p.code), ['TOO_LONG']);
  assert.deepEqual(validate([{ id: 'q', label: 'Q', type: 'number', integer: true }], { q: 1.5 }).map(p => p.code), ['NOT_WHOLE']);
  const field = Object.freeze({ id: 'n', label: 'Limit', type: 'currency', required: true, min: 0, max: 20 });
  const fields = Object.freeze([field]);
  const problems = n => validate(fields, Object.freeze({ n }));
  for (const value of ['', null, undefined]) assert.equal(problems(value)[0].code, 'REQUIRED');
  assert.deepEqual(problems(0), []);
  assert.deepEqual(problems(20), []);
  assert.equal(problems(-1)[0].code, 'BELOW_MINIMUM');
  assert.deepEqual(problems(21), [
    { field: 'n', code: 'ABOVE_MAXIMUM', message: 'Limit must not exceed 20.', severity: 'error' },
  ]);
  for (const value of [Infinity, NaN, 'bad']) assert.equal(problems(value)[0].code, 'NOT_A_NUMBER');
  assert.equal(validate([{ id: 'd', type: 'date', label: 'Date' }], { d: '20/12/2026' })[0].code, 'BAD_DATE');
}

if (require.main === module) {
  const fs = require('node:fs');
  const path = require('node:path');
  const directory = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'annper-validation-'));
  try {
    // No HTML, configuration, VM or neighbours available at the new location.
    const moved = path.join(directory, 'renamed.cjs');
    fs.copyFileSync(require.resolve('../../prototype/workspace-validation.js'), moved);
    const { validate } = require(moved);
    checkValidation(validate);

    // Discard just one rule's output. A different exception must not count as detection.
    const omitMaximum = (fields, values) => validate(fields, values).filter(p => p.code !== 'ABOVE_MAXIMUM');
    assert.throws(() => checkValidation(omitMaximum), error =>
      error.code === 'ERR_ASSERTION' && error.expected[0] === 'ABOVE_MAXIMUM' && error.actual.length === 0);
    console.log('PASS relocated Workspace validation and detection of a missing maximum check');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

module.exports = { checkValidation };
