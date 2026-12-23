import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import openapiTS, { astToString } from 'openapi-typescript';
import { withHost } from './host.mjs';

const reviewed = JSON.parse(await readFile('contract.json', 'utf8'));

await withHost(async base => {
  async function generate() {
    const response = await fetch(base + '/q/openapi?format=json', {
      headers: { accept: 'application/json' }, signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 200);
    const spec = await response.json();
    assert.deepEqual(spec, reviewed, 'Review the live API changes before updating contract.json');
    return astToString(await openapiTS(spec));
  }
  const types = await generate();
  assert.equal(await generate(), types, 'Inconsistent generated types');
  await writeFile('target/contract.d.ts', types);
  console.log('Live OpenAPI matches contract.json and both generations agree.');
});
