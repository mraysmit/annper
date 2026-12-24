import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, posix, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

/** The UI folders that each folder may import from, besides itself. */
const MAY_IMPORT = {
  client: [],
  components: [],
  workspace: ['client', 'components'],
  studio: ['client', 'components'],
}

/** Lists every import or browser API in the UI source that breaks the module rules. */
export function findViolations(root) {
  const found = []
  for (const [folder, allowed] of Object.entries(MAY_IMPORT)) {
    for (const entry of readdirSync(join(root, folder), { recursive: true })) {
      if (!/\.(tsx?|jsx?|mjs|css|html)$/.test(entry)) continue
      const file = posix.join(folder, entry.replaceAll('\\', '/'))
      const code = readFileSync(join(root, file), 'utf8')

      for (const target of importsIn(file, code)) {
        if (/^@reduxjs\/toolkit\/query/.test(target) && folder !== 'client') {
          found.push(`${file}: only client may talk to the server (${target})`)
        }
        if (!/^[./]/.test(target)) continue // a package
        const path = target.startsWith('/') ? target.slice(1) : posix.join(posix.dirname(file), target)
        if (folder === 'client' && path === 'target/generated/annper') continue
        const owner = path.split('/')[0]
        if (owner !== folder && !allowed.includes(owner)) {
          found.push(`${file}: ${folder} must not import ${target}`)
        }
      }
      if (/\bimport\.meta\.glob\b/.test(code)) {
        found.push(`${file}: import.meta.glob hides imports from this check`)
      }
      if (/\b(localStorage|indexedDB)\b/.test(code)) {
        found.push(`${file}: the server keeps user state, not the browser`)
      }
      if (folder !== 'client' && /\b(fetch\s*\(|XMLHttpRequest|EventSource|WebSocket|sendBeacon)/.test(code)) {
        found.push(`${file}: only client may talk to the server`)
      }
    }
  }
  return found
}

function importsIn(file, code) {
  if (/\.css$/.test(file)) return [...code.matchAll(/@import\s+(?:url\(\s*)?['"]?([^'")\s;]+)/g)].map(match => match[1])
  if (/\.html$/.test(file)) return [...code.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)\s*=\s*['"]([^'"]+)/g)].map(match => match[1])
  return ts.preProcessFile(code, true, true).importedFiles.map(imported => imported.fileName)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const found = findViolations(join(dirname(resolve(process.argv[1])), '..'))
  if (found.length) {
    console.error(found.join('\n'))
    process.exit(1)
  }
}
