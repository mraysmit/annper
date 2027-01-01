import { useEffect, useRef, useState } from 'react'
import { readFilters, RequestError, saveFilters } from '../client/hub'

type Filters = Record<string, string>
type Saved = Awaited<ReturnType<typeof readFilters>>

export function useFilters(version: string, enabled: boolean, refused?: (reason: RequestError) => void) {
  const [filters, apply] = useState<Filters>({})
  const [saved, setSaved] = useState<Saved>()
  const [error, fail] = useState('')
  const [notice, report] = useState('')
  const [busy, working] = useState(false)
  const [attempt, retry] = useState(0)
  const [target, setTarget] = useState(version)
  const write = useRef<symbol>()
  useEffect(() => {
    setTarget(version)
    setSaved(undefined)
    apply({})
    fail('')
    report('')
    working(false)
    retry(0)
    return () => { write.current = undefined }
  }, [version])
  useEffect(() => {
    if (!enabled || saved || target !== version) return
    let active = true
    readFilters(version).then(result => {
      if (!active) return
      setSaved(result)
      // A retry updates the revision without replacing the user's working filters.
      if (!attempt && !result.stale && result.filters) {
        const values: Filters = {}
        for (const [key, value] of Object.entries(result.filters)) if (value) values[key] = value
        apply(values)
      }
      if (attempt && !result.stale) report('Saved revision refreshed. Your current filters are unchanged.')
    }).catch(reason => {
      if (!active) return
      if (reason instanceof RequestError) refused?.(reason)
      fail('Unable to check saved filters.')
    })
    return () => { active = false }
  }, [enabled, saved, target, version, attempt, refused])

  async function save(reset = false) {
    if (!enabled || !saved || busy || target !== version) return
    const ticket = write.current = Symbol()
    working(true)
    report('')
    fail('')
    try {
      const result = await saveFilters(version, saved.revision, reset ? undefined : filters)
      if (write.current !== ticket) return
      setSaved(result)
      report(reset ? 'Saved filters reset. Your current filters are unchanged.' : 'Filters saved.')
    } catch (reason) {
      if (write.current !== ticket) return
      if (reason instanceof RequestError) refused?.(reason)
      fail(reason instanceof RequestError && reason.status === 409
        ? 'Saved filters changed. Check the latest revision before trying again.'
        : 'Unable to update saved filters. Check the latest revision before trying again.')
    } finally { if (write.current === ticket) working(false) }
  }

  const stale = saved?.stale ? 'The saved filters belong to an earlier definition. Save new filters or reset them.' : ''
  return { filters, apply, save, error: error || stale, notice, loading: enabled && (target !== version || (!saved && !error && !attempt)),
    canSave: !!saved && !busy && !error,
    canReset: !!saved && (saved.stale || !!saved.filters),
    check: () => { setSaved(undefined); fail(''); report(''); retry(n => n + 1) } }
}
