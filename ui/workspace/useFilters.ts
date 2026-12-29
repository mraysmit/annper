import { useEffect, useState } from 'react'
import { readFilters, RequestError, saveFilters } from '../client/hub'

type Filters = Record<string, string>
type Saved = Awaited<ReturnType<typeof readFilters>>

export function useFilters(version: string, enabled: boolean) {
  const [filters, apply] = useState<Filters>({})
  const [saved, setSaved] = useState<Saved>()
  const [error, fail] = useState('')
  const [notice, report] = useState('')
  const [busy, working] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!enabled || saved) return
    let active = true
    readFilters(version).then(result => {
      if (!active) return
      setSaved(result)
      // A retry updates the revision without replacing the user's working filters.
      if (!attempt && result.filters) {
        const values: Filters = {}
        for (const [key, value] of Object.entries(result.filters)) if (value) values[key] = value
        apply(values)
      }
      if (attempt && !result.stale) report('Saved revision refreshed. Your current filters are unchanged.')
    }).catch(() => { if (active) fail('Unable to check saved filters.') })
    return () => { active = false }
  }, [enabled, saved, version, attempt])

  async function save(reset = false) {
    if (!saved || busy) return
    working(true)
    report('')
    fail('')
    try {
      setSaved(await saveFilters(version, saved.revision, reset ? undefined : filters))
      report(reset ? 'Saved filters reset. Your current filters are unchanged.' : 'Filters saved.')
    } catch (reason) {
      fail(reason instanceof RequestError && reason.status === 409
        ? 'Saved filters changed. Check the latest revision before trying again.'
        : 'Unable to update saved filters. Check the latest revision before trying again.')
    } finally { working(false) }
  }

  const stale = saved?.stale ? 'The saved filters belong to an earlier definition. Save new filters or reset them.' : ''
  return { filters, apply, save, error: error || stale, notice, loading: enabled && !saved && !error && !attempt,
    canSave: !!saved && !busy && !error,
    canReset: !!saved && (saved.stale || !!saved.filters),
    check: () => { setSaved(undefined); fail(''); report(''); retry(n => n + 1) } }
}
