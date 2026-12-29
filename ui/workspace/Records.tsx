import { useEffect, useState, type FormEvent } from 'react'
import { Button } from 'antd'
import { DeleteOutlined, EditOutlined, FilterOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { checkSave, RequestError, rows, saveRows, type Batch, type Layout, type Row, type Screen } from '../client/hub'
import { Dialog } from '../components/Controls'

type Props = {
  version: string; screen: Screen; layout: Layout; lookups: Record<string, Row[]>; options: string[]
  changed: () => void
}
type Field = Screen['fields'][number]
type Action = 'INSERT' | 'UPDATE' | 'DELETE'
type Draft = { action: Action; original: Row; values: Row; latest?: Row; pending?: Batch }
type Filters = Record<string, string>

function formatted(field: Field, row: Row, lookups: Props['lookups']) {
  const raw = row[field.id]
  if (raw == null) return '—'
  const text = String(raw)
  switch (field.type) {
    case 'lookup': return String(lookups[field.list ?? '']?.find(item => item.id === raw)?.name ?? raw)
    case 'decimal': {
      const [whole, cents] = text.split('.')
      return '£' + BigInt(whole ?? '0').toLocaleString('en-GB') + '.' + (cents ?? '').padEnd(2, '0')
    }
    case 'boolean': return raw ? 'Yes' : 'No'
    case 'date': return text.split('-').reverse().join('/')
    case 'instant': return new Date(text).toLocaleString('en-GB', { timeZone: 'UTC' }) + ' UTC'
    default: return text
  }
}

export function Records({ screen, layout, lookups, version, options, changed }: Props) {
  const [data, setData] = useState<Row[]>([])
  const [selected, select] = useState('')
  const [filters, apply] = useState<Filters>({})
  const [showFilters, toggle] = useState(false)
  const [refresh, reload] = useState(0)
  const [draft, setDraft] = useState<Draft>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [group, setGroup] = useState(false)
  const grid = screen.type === 'grid'
  const allowed = (name: string) => options.includes(name)
  const display = group ? [...data].sort((a, b) => String(a.status).localeCompare(String(b.status))) : data
  const index = Math.max(0, display.findIndex(row => row.id === selected))
  const current = display[index]
  const editable = screen.fields.filter(field => !field.generated)
  const label = grid ? 'order' : 'customer'
  const submitLabel = draft?.pending ? 'Check status' : draft?.action === 'DELETE' ? 'Delete' : 'Save'
  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    rows(screen.id, version, filters).then(result => {
      if (alive) setData(result)
    }).catch(reason => {
      if (alive) { setData([]); setError(reason instanceof RequestError ? reason.message : 'Unable to read records.') }
    }).finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [version, screen.id, refresh, filters])

  function start(action: Action, row?: Row) {
    setError('')
    setNotice('')
    const values: Row = {}
    for (const field of editable) {
      values[field.id] = row?.[field.id] ?? (field.id === 'active' ? true : field.id === 'status' ? 'Draft' : null)
    }
    setDraft({ action, original: row ?? {}, values })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!draft || busy || draft.latest) return
    const { original, values, action } = draft
    const fields = action === 'DELETE' ? {} : Object.fromEntries(Object.entries(values)
      .filter(([key, value]) => action === 'INSERT' || value !== original[key]))
    if (action === 'UPDATE' && !Object.keys(fields).length) { setError('Change a value before saving.'); return }
    const batch: Batch = draft.pending ?? {
      definitionVersion: version, key: crypto.randomUUID(),
      changes: [{ action, fields, ...(action === 'INSERT' ? {} : { id: String(original.id), version: String(original.version) }) }],
    }
    setBusy(true)
    setError('')
    try {
      const result = draft.pending ? await checkSave(screen.id, batch) : await saveRows(screen.id, batch)
      if (result.outcome === 'UNKNOWN' || result.outcome === 'IN_PROGRESS') {
        setDraft({ ...draft, pending: batch })
        setError('Outcome unknown. Check the original request before changing this record. Reference ' + result.operation)
      } else if (result.outcome === 'CONFLICT') {
        const latest = (await rows(screen.id, version, { id: String(original.id) }))[0]
        if (!latest) { setDraft(undefined); reload(n => n + 1); setError('This record is no longer available.'); return }
        setDraft({ ...draft, latest, pending: undefined })
      } else if (result.outcome !== 'COMMITTED') {
        setDraft({ ...draft, pending: undefined })
        setError('The change was not saved. Check your entries. Reference ' + result.operation)
      } else {
        select(result.rows[0]?.id ?? String(original.id ?? ''))
        setDraft(undefined)
        setNotice(draft.pending ? 'Change confirmed. Reference ' + result.operation
          : (action === 'DELETE' ? 'Deleted ' : 'Saved ') + result.rows[0]?.id)
        reload(n => n + 1)
        changed()
      }
    } catch (reason) {
      if (reason instanceof RequestError && reason.status < 500) {
        setError(reason.message)
        if ([401, 403, 409].includes(reason.status)) location.reload()
      } else {
        setDraft({ ...draft, pending: batch })
        setError('Unable to confirm the outcome. Check the original request.')
      }
    } finally { setBusy(false) }
  }

  function control(field: Field, edit: Draft) {
    const raw = edit.values[field.id]
    const value = String(raw ?? '')
    const set = (next: Row[string]) => setDraft({ ...edit, values: { ...edit.values, [field.id]: next } })
    const codes = layout.codes[field.list ?? '']
    const lookup = lookups[field.list ?? '']
    if (field.type === 'boolean') return <label className="check" key={field.id}>
      <input type="checkbox" checked={raw === true} onChange={event => set(event.target.checked)} />{field.label}</label>
    return <label key={field.id}>{field.label}
      {codes || lookup ? <select value={value} required={field.required} onChange={event => set(event.target.value || null)}>
        <option value="">Select…</option>
        {codes?.map(code => <option key={code}>{code}</option>)}
        {lookup?.filter(item => item.active !== false || item.id === edit.original[field.id]).map(item =>
          <option value={String(item.id)} key={String(item.id)}>{item.name}{item.active === false ? ' (inactive)' : ''}</option>)}
      </select> : <input required={field.required} type={field.type === 'date' || field.type === 'email' ? field.type : 'text'}
        inputMode={field.type === 'decimal' ? 'decimal' : undefined} maxLength={field.maxLength || undefined}
        value={value} onChange={event => set(event.target.value || null)} />}
    </label>
  }

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next: Filters = {}
    new FormData(event.currentTarget).forEach((v, k) => { if (v) next[k] = String(v) })
    apply(next)
    select('')
  }

  return <>
    <div className="section">
      <div className="toolbar"><h3>{screen.title}</h3>
        {grid && allowed('Filter') && <Button icon={<FilterOutlined aria-hidden />} aria-expanded={showFilters}
          onClick={() => toggle(!showFilters)}>Filter{Object.keys(filters).length ? ' (' + Object.keys(filters).length + ')' : ''}</Button>}
        {grid && allowed('GroupBy') && <Button aria-pressed={group} onClick={() => setGroup(!group)}>Group by status</Button>}
        {allowed('Refresh') && <Button icon={<ReloadOutlined aria-hidden />} onClick={() => { reload(refresh + 1); changed() }}>Refresh</Button>}
        {allowed('Detach') && <a href={'/workspace/?screen=' + screen.id} target="_blank" rel="noopener noreferrer">Detach</a>}
        {allowed('New') && allowed('Save') && <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => start('INSERT')}>New</Button>}
        {allowed('Save') && (!grid || allowed('Edit')) && <Button icon={<EditOutlined aria-hidden />} disabled={!current || loading}
          onClick={() => start('UPDATE', current)}>Edit</Button>}
        {allowed('Delete') && <Button danger icon={<DeleteOutlined aria-hidden />} disabled={!current || loading}
          onClick={() => start('DELETE', current)}>Delete</Button>}
      </div>
      {showFilters && <form className="detail" onSubmit={filter}>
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
          <Button onClick={() => { apply({}); toggle(false) }}>Clear</Button></div>
      </form>}
      {!draft && error && <p role="alert">{error}</p>}
      {notice && <p role="status" className="notice">{notice}</p>}
      {loading ? <p role="status">Loading records…</p> : !current ? <p role="status">No records found.</p> :
        <div className="toolbar">
          {!grid && allowed('Previous') && <Button disabled={index === 0} onClick={() => select(String(display[index - 1]?.id))}>Previous</Button>}
          <span className="quiet">{grid ? data.length + (data.length === 1 ? ' order' : ' orders') : (index + 1) + ' of ' + data.length}</span>
          {!grid && allowed('Next') && <Button disabled={index + 1 >= data.length} onClick={() => select(String(display[index + 1]?.id))}>Next</Button>}
        </div>}
      {!grid && current && !loading && <div className="formGrid">
        {screen.fields.map(field => <label key={field.id}>{field.label}<input readOnly value={formatted(field, current, lookups)} /></label>)}
      </div>}
    </div>
    {grid && current && !loading && <div className="scroll" tabIndex={0} role="region" aria-label="Orders">
      <table><thead><tr>{screen.fields.map(field => <th key={field.id}>{field.label}</th>)}</tr></thead>
        <tbody>{display.map(row => <tr key={String(row.id)} className={current === row ? 'selected' : ''}
          onClick={() => select(String(row.id))}>
          {screen.fields.map(field => <td key={field.id} className={field.type === 'decimal' ? 'amount' : ''}>
            {field.id === 'id' ? <Button size="small" aria-pressed={current === row} onClick={() => select(String(row.id))}>{row.id}</Button>
              : formatted(field, row, lookups)}</td>)}
        </tr>)}</tbody></table>
    </div>}
    {draft && <Dialog title={({ INSERT: 'New ', UPDATE: 'Edit ', DELETE: 'Delete ' })[draft.action] + label}
      close={() => {
        if (busy) return
        if (draft.pending) setNotice('Save unconfirmed. Check Recent operations before submitting another change.')
        setDraft(undefined)
        setError('')
      }} cancelLabel={draft.pending ? 'Close draft' : 'Cancel'}>
      {error && <p role="alert">{error}</p>}
      {draft.latest ? <>
        <h3>This record has changed</h3>
        <div className="scroll"><table><thead><tr><th>Field</th><th>Original</th><th>Latest</th><th>Mine</th></tr></thead>
          <tbody>{editable.map(f => <tr key={f.id}><td>{f.label}</td><td>{formatted(f, draft.original, lookups)}</td>
            <td>{formatted(f, draft.latest!, lookups)}</td><td>{formatted(f, draft.values, lookups)}</td></tr>)}</tbody></table></div>
        <div className="toolbar"><Button onClick={() => { setDraft(undefined); reload(n => n + 1) }}>Use latest</Button>
          <Button onClick={() => {
            const latest = draft.latest!
            const values = { ...draft.values }
            editable.forEach(f => { if (values[f.id] === draft.original[f.id]) values[f.id] = latest[f.id] ?? null })
            setDraft({ ...draft, original: latest, values, latest: undefined })
          }}>Use mine</Button></div>
      </> : <form onSubmit={submit} className="detail">
        {draft.action === 'DELETE' ? <p>Delete {draft.original.id}? This change cannot be undone.</p>
          : <fieldset className="formGrid" disabled={busy || !!draft.pending}>{editable.map(field => control(field, draft))}</fieldset>}
        <div className="formActions"><Button type="primary" htmlType="submit" danger={draft.action === 'DELETE'}
          aria-label={submitLabel} aria-busy={busy} loading={busy}>{submitLabel}</Button></div>
      </form>}
    </Dialog>}
  </>
}
