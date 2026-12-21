// The review tables record earlier snapshots. The current test fixture follows
// the launcher, reference pages, documentation scripts and reference tests.
import { createHash } from 'node:crypto';
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const inventoryFile = join(root, 'tests/fixtures/reference-inventory.json');

export function referenceInventory() {
  const patterns = [
    'Start-Annper-Demo.cmd',
    'prototype/**/*.{html,js}',
    'docs/reviews/**/*.html',
    'scripts/documentation/*.ps1',
    'tests/**/*.{cjs,html,json}',
  ];
  const files = globSync(patterns, { cwd: root })
    .filter(name => join(root, name) !== inventoryFile)
    .map(name => name.split(sep).join('/')).sort();
  return Object.fromEntries(files.map(name => {
    const text = readFileSync(join(root, name), 'utf8').replaceAll('\r\n', '\n');
    const lines = text.replace(/\n$/, '').split('\n').length;
    const sha256 = createHash('sha256').update(text).digest('hex');
    return [name, { lines, sha256 }];
  }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const current = referenceInventory();
  const lines = Object.values(current).reduce((total, item) => total + item.lines, 0);
  console.log(Object.keys(current).length, 'files,', lines, 'lines');
  if (process.argv.includes('--write')) {
    writeFileSync(inventoryFile, JSON.stringify(current, null, 2) + '\n');
    console.log('Updated', relative(root, inventoryFile));
  }
}
