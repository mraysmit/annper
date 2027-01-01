import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Button } from 'antd'
import { DeleteOutlined, EditOutlined, FilterOutlined, PlusOutlined, ReloadOutlined, SwapOutlined, ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons'
import { checkSave, RequestError, rows, saveRows, type Batch, type Layout, type Row, type Screen } from '../client/hub'
import { useDraftProtection } from '../components/interaction'
import { displayFormat, type Sort } from './display'
import { Dialog } from '../components/Controls'
import { useFilters } from './useFilters'

export type RecordsProps = {
  version: string; screen: Screen; layout: Layout; lookups: Record<string, Row[]>; options: string[]
  locale: string; active: boolean; refreshId: number
  changed: (saved?: boolean) => void
  reattach?: () => void
  refused?: (reason: RequestError) => void
  suspended?: boolean
  blocked?: boolean
}
type Field = Screen['fields'][number]
type Action = 'INSERT' | 'UPDATE' | 'DELETE'
type Draft = {
  action: Action; original: Row; values: Row; version: string; shape: string; revalidate?: boolean
  conflict?: boolean; latest?: Row; pending?: Batch; reference?: string
}
type Filters = Record<string, string>

const criteria: Record<string, string> = {
  search: 'Search', region: 'Region', customer: 'Customer', from: 'From date', status: 'Status', hideCancelled: 'Hide cancelled',
}

function editValues(fields: Field[], row?: Row) {
  const values: Row = {}
  for (const field of fields) {
    values[field.id] = row?.[field.id] ?? (field.id === 'active' ? true : field.id === 'status' ? 'Draft' : null)
  }
  return values
}

function focusReview(heading: HTMLHeadingElement | null) {
  heading?.focus()
}

export function Records({ screen, layout, lookups, version, options, locale, active, refreshId, changed, reattach,
  refused, suspended, blocked }: RecordsProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  const tableBody = useRef<HTMLTableSectionElement>(null)
  const mounted = useRef(false)
  const previous = useRef(0)
  const form = useRef<HTMLFormElement>(null)
  const [sort, setSort] = useState<Sort>()
  const { format, order } = useMemo(() => displayFormat(locale, lookups), [locale, lookups])
  const [data, setData] = useState<Row[]>([])
  const [selected, select] = useState('')
  const [showFilters, toggle] = useState(false)
  const [refresh, reload] = useState(0)
  const [draft, setDraft] = useState<Draft>()
  const [reviewError, failReview] = useState('')
  const [closed, closePending] = useState(false)
  const [picker, pick] = useState<Field>()
  const [query, search] = useState('')
  const [discard, askDiscard] = useState(false)
  const [error, setError] = useState('')
  const [readError, failRead] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [group, setGroup] = useState(false)
  const grid = screen.type === 'grid'
  const allowed = (name: string) => options.includes(name)
  const preference = useFilters(version, active && !suspended && grid && allowed('Filter'), refused)
  const { filters, apply } = preference
  const display = useMemo(() => order(data, group, sort), [order, data, group, sort])
  const dirty = !!draft && (draft.action === 'INSERT' || Object.entries(draft.values)
    .some(([key, value]) => value !== draft.original[key]))
  useDraftProtection(dirty || busy || !!draft?.pending)
  const index = Math.max(0, display.findIndex(row => row.id === selected))
  const current = display[index]
  const editable = useMemo(() => screen.fields.filter(field => !field.generated), [screen])
  // Captions and layout order do not affect the submitted change. Field rules and choice sets do.
  const shape = JSON.stringify(editable.map(f => [f.id, f.type, f.list, f.required, f.maxLength,
    f.list && (layout.codes[f.list] ?? layout.lookups[f.list])]).sort())
  const checking = !!draft && !draft.pending && (draft.version !== version || draft.conflict && !draft.latest)
  const locked = !!blocked || !!draft?.pending
  const matches = picker && draft ? choices(picker, draft)?.filter(row =>
    (row.id + ' ' + row.name).toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale))) : []
  const label = screen.id === 'orders' ? 'order' : screen.id === 'customers' ? 'customer' : 'record'
  const submitLabel = draft?.pending ? 'Check status' : draft?.action === 'DELETE' ? 'Delete' : 'Save'
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  useEffect(() => {
    setData([])
    setLoading(true)
    setSort(undefined)
    toggle(false)
    pick(undefined)
    search('')
    askDiscard(false)
    failReview('')
  }, [version])
  useEffect(() => {
    if (!active || suspended || preference.loading) return
    let alive = true
    const force = previous.current !== refreshId
    previous.current = refreshId
    setLoading(true)
    failRead('')
    rows(screen.id, version, filters, force).then(result => {
      if (alive) setData(result)
    }).catch(reason => {
      if (!alive) return
      if (reason instanceof RequestError) refused?.(reason)
      setData([])
      failRead(reason instanceof RequestError ? reason.message : 'Unable to read records.')
    }).finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [version, screen.id, refresh, filters, active, refreshId, preference.loading, suspended, refused])

  // A publication can change row scope without changing the list of available commands.
  // Never infer access from a cached list or expose an old row while this check is outstanding.
  useEffect(() => {
    if (!draft || !checking || busy || suspended || reviewError || !active) return
    let alive = true
    const id = String(draft.original.id)
    const verify = draft.action === 'INSERT' ? Promise.resolve([]) : rows(screen.id, version, { id }, true)
    verify.then(items => {
      if (!alive) return
      const latest = items[0]
      if (draft.action !== 'INSERT' && (items.length !== 1 || !latest || latest.id !== id || !latest.version)) {
        setDraft(undefined)
        setError('This record is no longer available.')
        reload(n => n + 1)
        return
      }
      const conflict = draft.conflict || (latest && latest.version !== draft.original.version)
      const values = editValues(editable, latest)
      for (const field of editable) {
        if (Object.hasOwn(draft.values, field.id)) values[field.id] = draft.values[field.id]!
      }
      setDraft({ ...draft, version, shape, values,
        revalidate: draft.revalidate || draft.shape !== shape,
        conflict, latest: conflict ? latest : undefined })
    }).catch(reason => {
      if (!alive) return
      if (reason instanceof RequestError) refused?.(reason)
      failReview(reason instanceof RequestError ? reason.message : 'Unable to check the current record.')
    })
    return () => { alive = false }
  }, [draft, checking, busy, suspended, reviewError, active, screen.id, version, editable, shape, refused])

  function start(action: Action, row?: Row) {
    if (locked || draft) return
    setError('')
    setNotice('')
    failReview('')
    setDraft({ action, original: row ?? {}, values: editValues(editable, row), version, shape })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!draft || busy || checking || draft.latest || (!draft.pending && (blocked || draft.revalidate))) return
    const { original, values, action } = draft
    const fields = action === 'DELETE' ? {} : Object.fromEntries(Object.entries(values)
      .filter(([key, value]) => action === 'INSERT' || value !== original[key]))
    if (action === 'UPDATE' && !Object.keys(fields).length) { setError('Change a value before saving.'); return }
    const batch: Batch = draft.pending ?? {
      definitionVersion: version, key: crypto.randomUUID(),
      changes: [{ action, fields, ...(action === 'INSERT' ? {} : { id: String(original.id), version: String(original.version) }) }],
    }
    const reference = draft.pending && draft.reference ? draft.reference : crypto.randomUUID()
    setBusy(true)
    setError('')
    try {
      const result = draft.pending ? await checkSave(screen.id, batch) : await saveRows(screen.id, batch, reference)
      if (!mounted.current) return
      if (result.outcome === 'UNKNOWN' || result.outcome === 'IN_PROGRESS') {
        setDraft({ ...draft, pending: batch, reference })
        setError('Outcome unknown. Check the original request before changing this record. Correlation ID ' + reference)
      } else if (result.outcome === 'CONFLICT') {
        setDraft({ ...draft, conflict: true, pending: undefined })
      } else if (result.outcome !== 'COMMITTED') {
        setDraft({ ...draft, pending: undefined })
        setError('The change was not saved. Check your entries. Correlation ID ' + reference)
      } else {
        select(result.rows[0]?.id ?? String(original.id ?? ''))
        setDraft(undefined)
        setNotice(draft.pending ? 'Change confirmed. Reference ' + result.operation
          : (action === 'DELETE' ? 'Deleted ' : 'Saved ') + result.rows[0]?.id)
        changed(true)
      }
    } catch (reason) {
      if (!mounted.current) return
      if (reason instanceof RequestError && reason.status < 500) {
        setError(reason.message)
        refused?.(reason)
        if (reason.status === 409 && !draft.pending) setDraft({ ...draft, revalidate: true })
      } else {
        setDraft({ ...draft, pending: batch, reference })
        setError('Unable to confirm the outcome. Check the original request. Correlation ID ' + reference)
      }
    } finally { if (mounted.current) setBusy(false) }
  }

  function choices(field: Field, edit: Draft) {
    return lookups[field.list ?? '']?.filter(item => item.active !== false || item.id === edit.original[field.id])
  }

  function control(field: Field, edit: Draft) {
    const raw = edit.values[field.id]
    const value = String(raw ?? '')
    const set = (next: Row[string]) => setDraft({ ...edit, values: { ...edit.values, [field.id]: next } })
    const codes = layout.codes[field.list ?? '']
    const lookup = choices(field, edit)
    const openPicker = () => { search(''); pick(field) }
    if (field.type === 'boolean') return <label className="check" key={field.id}>
      <input type="checkbox" checked={raw === true} onChange={event => set(event.target.checked)} />{field.label}</label>
    return <div key={field.id}><label>{field.label}
      {codes || lookup ? <select value={value} required={field.required} onChange={event => set(event.target.value || null)}
        onKeyDown={event => { if (lookup && event.key === 'Enter') { event.preventDefault(); openPicker() } }}>
        <option value="">Select…</option>
        {codes?.map(code => <option key={code}>{code}</option>)}
        {lookup?.map(item =>
          <option value={String(item.id)} key={String(item.id)}>{item.name}{item.active === false ? ' (inactive)' : ''}</option>)}
      </select> : <input required={field.required} type={field.type === 'date' || field.type === 'email' ? field.type : 'text'}
        inputMode={field.type === 'decimal' ? 'decimal' : undefined} maxLength={field.maxLength || undefined}
        value={value} onChange={event => set(event.target.value || null)} />}
    </label>
      {lookup && <Button type="link" aria-haspopup="dialog" onClick={openPicker}>Choose {field.label.toLowerCase()}</Button>}
    </div>
  }

  function removeFilter(name?: string) {
    apply(Object.fromEntries(Object.entries(filters).filter(([key]) => name && key !== name)))
    toggle(false)
    select('')
    heading.current?.focus()
  }

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next: Filters = {}
    new FormData(event.currentTarget).forEach((v, k) => { if (v) next[k] = String(v) })
    apply(next)
    select('')
  }

  function revalidate(edit: Draft) {
    if (!form.current?.reportValidity()) return
    const invalid = editable.find(field => {
      const value = String(edit.values[field.id] ?? '')
      const codes = layout.codes[field.list ?? '']
      const lookup = choices(field, edit)
      return (field.maxLength > 0 && value.length > field.maxLength) ||
        (!!value && (codes && !codes.includes(value) || lookup && !lookup.some(item => item.id === value)))
    })
    if (invalid) { setError('Check ' + invalid.label + ' against the current definition.'); return }
    setError('')
    setDraft({ ...edit, revalidate: false })
  }

  if (suspended || !active) return null
  return <>
    <div className="section">
      <div className="toolbar"><h3 ref={heading} tabIndex={-1}>{screen.title}</h3>
        {grid && allowed('Filter') && <Button disabled={preference.loading} icon={<FilterOutlined aria-hidden />} aria-expanded={showFilters}
          onClick={() => toggle(!showFilters)}>Filter{Object.keys(filters).length ? ' (' + Object.keys(filters).length + ' active)' : ''}</Button>}
        {grid && allowed('GroupBy') && <Button aria-pressed={group} onClick={() => setGroup(!group)}>Group by status</Button>}
        {allowed('Refresh') && <Button icon={<ReloadOutlined aria-hidden />} onClick={() => changed()}>Refresh</Button>}
        {reattach ? <Button onClick={() => { reattach(); heading.current?.focus() }}>Reattach</Button>
          : allowed('Detach') && <a href={'/workspace/?screen=' + encodeURIComponent(screen.id) + '&detached=1'}
            target="_blank" rel="noopener noreferrer">Detach</a>}
        {allowed('New') && allowed('Save') && <Button type="primary" disabled={locked} icon={<PlusOutlined aria-hidden />} onClick={() => start('INSERT')}>New</Button>}
        {allowed('Save') && (!grid || allowed('Edit')) && <Button icon={<EditOutlined aria-hidden />} disabled={locked || !current || loading}
          onClick={() => start('UPDATE', current)}>Edit</Button>}
        {allowed('Delete') && <Button danger icon={<DeleteOutlined aria-hidden />} disabled={locked || !current || loading}
          onClick={() => start('DELETE', current)}>Delete</Button>}
      </div>
      {blocked && !draft?.pending && <p role="status">Check Recent operations before making another change.</p>}
      {closed && draft?.pending && <div role="alert">Save unconfirmed. Correlation ID {draft.reference}{' '}
        <Button onClick={() => closePending(false)}>Review save</Button></div>}
      {!showFilters && Object.keys(filters).length > 0 && <div className="toolbar criteria">
        {Object.entries(filters).map(([name, value]) => {
          const caption = name === 'customer' ? lookups.customers?.find(row => row.id === value)?.name ?? value : value
          const label = criteria[name] + (name === 'hideCancelled' ? '' : ' ' + caption)
          return <Button key={name} aria-label={'Remove filter: ' + label} onClick={() => removeFilter(name)}>{label} ×</Button>
        })}
        <Button onClick={() => removeFilter()}>Clear filters</Button>
      </div>}
      {showFilters && <form className="detail" role="search" aria-label={'Filter ' + screen.title} onSubmit={filter}>
        <div className="formGrid">
          <label>Status<select name="status" defaultValue={filters.status}><option value="">All</option>
            {layout.codes['order-status']?.map(value => <option key={value}>{value}</option>)}</select></label>
          {allowed('Search') && <label>Search<input name="search" defaultValue={filters.search} maxLength={128} /></label>}
          <label>Region<select name="region" defaultValue={filters.region}><option value="">All</option>
            {layout.codes.regions?.map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Customer<select name="customer" defaultValue={filters.customer}><option value="">All</option>
            {lookups.customers?.map(row => <option key={String(row.id)} value={String(row.id)}>{row.name}</option>)}</select></label>
          <label>From date<input type="date" name="from" defaultValue={filters.from} /></label>
          <label className="check"><input type="checkbox" name="hideCancelled" value="true" defaultChecked={!!filters.hideCancelled} />Hide cancelled</label>
        </div>
        <div className="toolbar"><Button type="primary" htmlType="submit">Apply</Button>
          <Button onClick={() => removeFilter()}>Clear</Button>
          <Button disabled={!preference.canSave || !Object.keys(filters).length}
            onClick={() => void preference.save()}>Save applied filters</Button>
          <Button disabled={!preference.canSave || !preference.canReset}
            onClick={() => void preference.save(true)}>Reset saved filters</Button></div>
      </form>}
      {preference.error && <div role="alert">{preference.error}
        <Button onClick={preference.check}>Check saved filters</Button></div>}
      {preference.notice && <p role="status">{preference.notice}</p>}
      {readError && <div role="alert">{readError} <Button onClick={() => changed()}>Retry</Button></div>}
      {!draft && error && <p role="alert">{error}</p>}
      {notice && <p role="status" className="notice">{notice}</p>}
      {loading ? <p role="status">Loading records…</p> : readError ? null : !current ? <p role="status">No records found.</p> :
        <div className="toolbar">
          {!grid && allowed('Previous') && <Button disabled={index === 0} onClick={() => select(String(display[index - 1]?.id))}>Previous</Button>}
          <span className="quiet" role="status" aria-atomic="true">{grid ? data.length.toLocaleString(locale) + ' ' + label + (data.length === 1 ? '' : 's')
            : (index + 1).toLocaleString(locale) + ' of ' + data.length.toLocaleString(locale)}</span>
          {grid && <Button onClick={() => tableBody.current?.querySelector('button')?.focus()}>Skip to rows</Button>}
          {!grid && allowed('Next') && <Button disabled={index + 1 >= data.length} onClick={() => select(String(display[index + 1]?.id))}>Next</Button>}
        </div>}
      {!grid && current && !loading && <div className="formGrid">
        {screen.fields.map(field => <label key={field.id}>{field.label}<input readOnly value={format(field, current)} /></label>)}
      </div>}
    </div>
    {grid && current && !loading && <div className="scroll ordersGrid" tabIndex={0} role="region" aria-label={screen.title}>
      <table aria-label={screen.title}><thead><tr>{screen.fields.map(field => {
        const sorted = sort?.field.id === field.id
        const Icon = !sorted ? SwapOutlined : sort.descending ? ArrowDownOutlined : ArrowUpOutlined
        return <th key={field.id} scope="col" className={field.id === 'id' ? 'rowKey' : undefined}
          aria-sort={sorted ? sort.descending ? 'descending' : 'ascending' : 'none'}>
          <button type="button" className="sortButton" aria-label={'Sort by ' + field.label} onClick={() => {
            if (!selected && current) select(String(current.id))
            setSort({ field, descending: sorted && !sort.descending })
          }}>{field.label}<Icon aria-hidden /></button>
        </th>
      })}</tr></thead>
        <tbody ref={tableBody}>{display.map(row => <tr key={String(row.id)} className={current === row ? 'selected' : ''}
          onClick={() => select(String(row.id))}>
          {screen.fields.map(field => field.id === 'id'
            ? <th key={field.id} className="rowKey" scope="row">
              <Button size="small" aria-pressed={current === row}
                onClick={() => select(String(row.id))}>{row.id}</Button>
            </th>
            : <td key={field.id} className={field.type === 'decimal' ? 'amount' : ''}>{format(field, row)}</td>)}
        </tr>)}</tbody></table>
    </div>}
    {draft && !closed && <Dialog title={({ INSERT: 'New ', UPDATE: 'Edit ', DELETE: 'Delete ' })[draft.action] + label}
      close={() => {
        if (busy) return
        if (draft.latest) { setDraft({ ...draft, conflict: false, latest: undefined }); return }
        if (draft.pending) { closePending(true); return }
        if (dirty) { askDiscard(true); return }
        setDraft(undefined)
        setError('')
      }} cancelLabel={draft.pending ? 'Close draft' : 'Cancel'}>
      {error && <p role="alert">{error}</p>}
      {checking ? reviewError ? <div role="alert">{reviewError} <Button onClick={() => failReview('')}>Retry</Button></div>
        : <p role="status">Checking the current record…</p> : draft.latest ? <>
        <h3 tabIndex={-1} ref={focusReview}>This record has changed</h3>
        <div className="scroll"><table><thead><tr><th>Field</th><th>Original</th><th>Latest</th><th>Mine</th></tr></thead>
          <tbody>{editable.map(f => <tr key={f.id}><td>{f.label}</td><td>{format(f, draft.original)}</td>
            <td>{format(f, draft.latest!)}</td><td>{format(f, draft.values)}</td></tr>)}</tbody></table></div>
        <div className="toolbar"><Button onClick={() => { setDraft(undefined); changed() }}>Use latest</Button>
          <Button onClick={() => {
            const latest = draft.latest!
            const values = { ...draft.values }
            editable.forEach(f => { if (values[f.id] === draft.original[f.id]) values[f.id] = latest[f.id] ?? null })
            setDraft({ ...draft, original: latest, values, conflict: false, latest: undefined })
          }}>Use mine</Button></div>
      </> : <form onSubmit={submit} ref={form} className="detail">
        {draft.revalidate && !draft.pending && <p role="alert">The definition changed. Revalidate your entries or discard this draft.</p>}
        {draft.pending && draft.version !== version ? null : draft.action === 'DELETE'
          ? <p>Delete {draft.original.id}? This change cannot be undone.</p>
          : <fieldset className="formGrid" disabled={busy || !!draft.pending}>{editable.map(field => control(field, draft))}</fieldset>}
        <div className="formActions">
          {draft.revalidate && !draft.pending && <Button onClick={() => revalidate(draft)}>Revalidate</Button>}
          <Button type="primary" htmlType="submit" danger={draft.action === 'DELETE'} disabled={!draft.pending && (blocked || draft.revalidate)}
          aria-label={submitLabel} aria-busy={busy} loading={busy}>{submitLabel}</Button></div>
      </form>}
    </Dialog>}
    {discard && draft && <Dialog title="Discard changes?" cancelLabel="Cancel" close={() => askDiscard(false)}>
      <p>Your changes to this {label} have not been saved.</p>
      <div className="formActions"><Button danger onClick={() => {
        askDiscard(false); setDraft(undefined); setError('')
      }}>Discard</Button></div>
    </Dialog>}
    {picker && draft && <Dialog title={'Look up ' + picker.label.toLowerCase()} close={() => pick(undefined)}>
      <label>Search<input type="search" value={query} onChange={event => search(event.target.value)}
        onKeyDown={event => {
          // Chrome would otherwise clear a nonempty search before cancelling the dialog.
          if (event.key === 'Escape') { event.preventDefault(); pick(undefined) }
        }} /></label>
      <div className="foundList">
        {!matches?.length && <p role="status">No matching records.</p>}
        {matches?.map(row =>
          <button key={String(row.id)} className="found" onClick={() => {
            setDraft({ ...draft, values: { ...draft.values, [picker.id]: row.id! } })
            pick(undefined)
          }}><strong>{row.name}</strong><small>{row.id}</small></button>)}
      </div>
    </Dialog>}
  </>
}
