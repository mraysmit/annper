// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { findViolations } from '../scripts/boundaries.mjs'

let root

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'annper-boundaries-'))
  for (const folder of ['client', 'components', 'workspace', 'studio/pages']) mkdirSync(join(root, folder), { recursive: true })
})
afterEach(() => rmSync(root, { recursive: true }))

const check = (file, code) => {
  writeFileSync(join(root, file), code)
  return findViolations(root)
}

test.each([
  ['studio/pages/Page.tsx', "import { Table } from 'antd'; import { get } from '../../client'; import '../main'"],
  ['workspace/main.tsx', "import { Page } from '../components/Page'"],
  ['client/index.ts', "import { createApi } from '@reduxjs/toolkit/query/react'; fetch('/api/v1/session')"],
  ['client/index.ts', "import type { paths } from '../target/generated/annper'"],
])('accepts allowed code in %s', (file, code) => {
  expect(check(file, code)).toEqual([])
})

test.each([
  ['a static import', 'studio/main.tsx', "import { Grid } from '../workspace/Grid'"],
  ['a type import', 'studio/main.tsx', "import type { Grid } from '../workspace/Grid'"],
  ['generated types outside the client', 'workspace/main.tsx', "import type { paths } from '../target/generated/annper'"],
  ['other build outputs', 'client/index.ts', "import '../target/generated/unrelated'"],
  ['a re-export', 'studio/main.tsx', "export * from '../workspace/Grid'"],
  ['a dynamic import', 'studio/pages/Page.tsx', "const page = import('../../workspace/Grid')"],
  ['an import from the project root', 'studio/main.tsx', "import '/workspace/Grid'"],
  ['a stylesheet', 'studio/main.css', "@import '../workspace/grid.css';"],
  ['a page', 'studio/index.html', '<script type="module" src="../workspace/main.tsx"></script>'],
  ['the opposite direction', 'workspace/main.tsx', "import '../studio/main'"],
  ['an application in shared code', 'components/Page.tsx', "import '../studio/main'"],
  ['the server client in shared controls', 'components/Page.tsx', "import '../client'"],
  ['prototype code', 'workspace/main.tsx', "import '../../prototype/app.js'"],
])('rejects an import through %s', (_, file, code) => {
  expect(check(file, code)).toEqual([expect.stringContaining(`${file}: ${file.split('/')[0]} must not import`)])
})

test.each([
  ['studio/main.tsx', "fetch('/api/v1/session')", 'only client may talk to the server'],
  ['workspace/main.tsx', "import { createApi } from '@reduxjs/toolkit/query/react'", 'only client may talk to the server'],
  ['client/index.ts', "localStorage.setItem('filter', 'open')", 'the server keeps user state'],
  ['studio/main.tsx', "import.meta.glob('../workspace/*.tsx')", 'import.meta.glob hides imports'],
])('rejects %s containing %s', (file, code, message) => {
  expect(check(file, code)).toEqual([expect.stringContaining(message)])
})
