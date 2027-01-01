// Per-window response bodies. Only a matching, freshly authorized 304 permits reuse.
type Entry = { tag: string; value: unknown; expires: number }
let scope: string | undefined
let entries = new Map<string, Entry>()

export function clearRepresentations() {
  entries.clear()
  entries = new Map()
}

export function setReadScope(next?: string) {
  if (!next || next !== scope) clearRepresentations()
  scope = next
}

export function conditionalRead(path: string, refresh: boolean) {
  const current = entries
  const previous = current.get(path)
  const saved = !refresh && previous && previous.expires > performance.now() ? previous : undefined
  const headers: Record<string, string> = saved ? { 'If-None-Match': saved.tag } : {}
  return {
    headers,
    read(tag: string | null) {
      if (current !== entries || !saved || saved.tag !== tag) throw new Error('Unconfirmed conditional response')
      return saved.value
    },
    store(tag: string | null, value: unknown) {
      if (current !== entries || !scope) return
      current.delete(path)
      if (!tag || !/^"[0-9a-f-]{36}"$/.test(tag)) return
      if (current.size >= 32) current.delete(current.keys().next().value!)
      current.set(path, { tag, value, expires: performance.now() + 30_000 })
    },
  }
}
