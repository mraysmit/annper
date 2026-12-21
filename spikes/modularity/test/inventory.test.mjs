import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inventoryFile, referenceInventory } from '../../../scripts/documentation/Build-ReferenceInventory.mjs';

test('M15 reference source inventory matches the reviewed paths and normalized contents', () => {
  const expected = JSON.parse(readFileSync(inventoryFile, 'utf8'));
  const current = referenceInventory();
  assert.deepEqual(Object.keys(current), Object.keys(expected), 'Reference file set changed');
  for (const [path, record] of Object.entries(expected)) {
    assert.deepEqual(current[path], record, path);
  }
});
