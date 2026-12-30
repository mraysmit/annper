import { useEffect, useRef, useState } from 'react'
import { Button } from 'antd'
import { LeftOutlined, ReloadOutlined, RightOutlined, SaveOutlined } from '@ant-design/icons'
import { checkSave, RequestError, saveRows, stockRows, type Batch, type Stock } from '../client/hub'
import { Dialog } from '../components/Controls'
import { useDraftProtection } from '../components/interaction'
import type { RecordsProps } from './Records'

type Pending = { batch: Batch; reference: string }
type Draft = Record<string, string>

function valid(value: string, reserved: string) {
  return /^(0|[1-9]\d{0,18})$/.test(value) && BigInt(value) + BigInt(reserved) < 2n ** 63n
}

export function Inventory({ screen, lookups, version, active, options, refreshId, changed, reattach, locale }: RecordsProps) {
  const products = lookups.products ?? []
  const [product, select] = useState(() => {
    const requested = new URLSearchParams(location.search).get('product')
    return String(products.find(item => item.id === requested)?.id ?? products[0]?.id ?? '')
  })
  const index = products.findIndex(item => item.id === product)
  const [records, load] = useState<Stock[]>()
  const [draft, edit] = useState<Draft>({})
  const [discard, ask] = useState<string>()
  const [latest, conflict] = useState<Stock[]>()
  const [pending, hold] = useState<Pending>()
  const [busy, saving] = useState(false)
  const [error, fail] = useState('')
  const [notice, inform] = useState('')
  const [revision, refresh] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const allowed = (option: string) => options.includes(option)
  const dirty = Object.keys(draft).length > 0
  const locked = busy || !!pending
  useDraftProtection(dirty)
  useEffect(() => { if (active) heading.current?.focus() }, [active])
  useEffect(() => {
    if (!active || !product || dirty || locked) return
    let current = true
    load(undefined)
    fail('')
    stockRows(version, product).then(items => { if (current) load(items) })
      .catch(reason => { if (current) fail(reason instanceof RequestError ? reason.message : 'Unable to load stock.') })
    return () => { current = false }
  }, [active, product, version, revision, refreshId, dirty, locked])

  function move(to: string) {
    load(undefined)
    edit({})
    conflict(undefined)
    ask(undefined)
    select(to)
    refresh(n => n + 1)
    inform('')
  }
  function navigate(to: string) {
    if (!locked && to !== product) {
      if (dirty) ask(to)
      else move(to)
    }
  }
  function update(row: Stock, value: string) {
    const next = { ...draft }
    if (value === row.available) delete next[row.id]
    else next[row.id] = value
    edit(next)
    fail('')
    inform('')
  }

  const edits = records?.filter(row => Object.hasOwn(draft, row.id)) ?? []
  const invalid = edits.some(row => !valid(draft[row.id]!, row.reserved))
  const total = invalid ? null : records?.reduce((sum, row) => sum + BigInt(draft[row.id] ?? row.available), 0n)
  const format = (value: string | bigint) => BigInt(value).toLocaleString(locale)
  const current = (row: Stock) => latest?.find(item => item.id === row.id)
  async function review() {
    try {
      conflict(await stockRows(version, product))
      fail('')
    } catch { fail('Unable to load current stock. Review again before saving.') }
  }
  async function save() {
    if (busy || !allowed('Save') || !dirty || invalid || latest || edits.length > 100) return
    const batch: Batch = pending?.batch ?? {
      definitionVersion: version, key: crypto.randomUUID(), product,
      changes: edits.map(row => ({ action: 'UPDATE', id: row.id, version: row.version, fields: { available: draft[row.id] } })),
    }
    const reference = pending?.reference ?? crypto.randomUUID()
    saving(true)
    fail('')
    inform('')
    try {
      const result = pending ? await checkSave('inventory', batch) : await saveRows('inventory', batch, reference)
      if (result.outcome === 'UNKNOWN' || result.outcome === 'IN_PROGRESS') {
        hold({ batch, reference })
      } else {
        hold(undefined)
        if (result.outcome === 'COMMITTED') {
          edit({})
          inform('Stock saved. Reference ' + result.operation)
          changed(true)
        } else if (result.outcome === 'CONFLICT') {
          conflict([])
          await review()
        } else fail('No stock changes were saved. Correlation ID ' + reference)
      }
    } catch (reason) {
      if (!pending && reason instanceof RequestError && reason.status < 500) {
        fail(reason.message)
        if ([401,403,409].includes(reason.status)) location.reload()
      } else hold({ batch, reference })
    } finally { saving(false) }
  }

  return <div className="section">
    <div className="toolbar">
      <h3 tabIndex={-1} ref={heading}>{screen.title}</h3>
      {allowed('Refresh') && <Button disabled={locked} icon={<ReloadOutlined aria-hidden />}
        onClick={() => dirty ? ask(product) : move(product)}>Refresh</Button>}
      {reattach ? <Button onClick={reattach}>Reattach</Button> : allowed('Detach') && !dirty &&
        <a href={'/workspace/?screen=inventory&detached=1&product=' + encodeURIComponent(product)}
          target="_blank" rel="noopener noreferrer">Detach</a>}
      {dirty && !pending && <Button disabled={busy} onClick={() => ask(product)}>Discard changes</Button>}
      {allowed('Save') && <Button type="primary" icon={<SaveOutlined aria-hidden />} loading={busy}
        disabled={!dirty || invalid || !!latest || edits.length > 100} onClick={save}>{pending ? 'Check status' : 'Save'}</Button>}
    </div>
    <div className="toolbar">
      <label>Product<select value={product} disabled={locked} onChange={event => navigate(event.target.value)}>
        {products.map(item => <option key={String(item.id)} value={String(item.id)}>{item.name}</option>)}
      </select></label>
      {allowed('Previous') && <Button disabled={locked || index <= 0} icon={<LeftOutlined aria-hidden />}
        onClick={() => navigate(String(products[index - 1]?.id))}>Previous</Button>}
      {allowed('Next') && <Button disabled={locked || index < 0 || index >= products.length - 1} icon={<RightOutlined aria-hidden />}
        onClick={() => navigate(String(products[index + 1]?.id))}>Next</Button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status" className="notice">{notice}</p>}
    {pending && <p role="alert">Save unconfirmed. Check status before making further changes. Correlation ID {pending.reference}</p>}
    {edits.length > 100 && <p role="alert">Change at most 100 warehouses in one save.</p>}
    {invalid && <p role="alert">Enter a non-negative whole number within the stock range.</p>}
    {!product ? <p>No products available.</p> : !records ? !error && <p role="status">Loading stock…</p>
      : !records.length ? <p role="status">No stock locations for this product.</p> : <>
        <p role="status">{records.length} stock {records.length === 1 ? 'location' : 'locations'} · Total available {total == null ? '—' : format(total)}</p>
        <div className="scroll" tabIndex={0} role="region" aria-label="Warehouse stock">
          <table><thead><tr>{screen.fields.map(field => <th key={field.id} scope="col">{field.label}</th>)}</tr></thead>
            <tbody>{records.map(row => {
              const value = draft[row.id] ?? row.available
              const amount = valid(value, row.reserved) ? BigInt(value) : null
              const values: Record<string,string> = { warehouse: row.warehouse, reserved: format(row.reserved),
                onHand: amount == null ? '—' : format(amount + BigInt(row.reserved)), reorderAt: format(row.reorderAt),
                available: amount == null ? '—' : format(amount), status: amount == null ? '—' :
                  amount <= BigInt(row.reorderAt) ? 'Reorder' : 'Healthy' }
              return <tr key={row.id}>{screen.fields.map(field => field.id === 'warehouse'
                ? <th key={field.id} scope="row">{row.warehouse}</th>
                : <td key={field.id}>{field.id === 'available' && allowed('Save')
                  ? <input value={value} size={10} inputMode="numeric" disabled={locked || !!latest}
                    aria-label={field.label + ' · ' + row.warehouse} aria-invalid={amount == null}
                    onChange={event => update(row, event.target.value)} /> : values[field.id]}</td>)}</tr>
            })}</tbody>
          </table>
        </div>
      </>}
    {latest && <div className="detail">
      <p role="alert">Stock has changed. No rows were saved. Review all changes before saving again.</p>
      {edits.map(row => <p key={row.id}>{row.warehouse} · Original {row.available} · Current {current(row)?.available ?? 'Unavailable'} · Proposed {draft[row.id]}</p>)}
      <div className="toolbar">
        <Button disabled={busy || edits.some(row => !current(row))} onClick={() => {
          load(latest)
          edit(Object.fromEntries(edits.filter(row => current(row)?.available !== draft[row.id]).map(row => [row.id, draft[row.id]!])))
          conflict(undefined)
        }}>Keep proposed changes</Button>
        <Button disabled={busy} onClick={() => move(product)}>Use current stock</Button>
        <Button disabled={busy} onClick={async () => { saving(true); await review(); saving(false) }}>Review again</Button>
      </div>
    </div>}
    {discard && <Dialog title="Discard stock changes?" close={() => ask(undefined)} cancelLabel="Cancel">
      <p>Unsaved changes for this product will be lost.</p>
      <Button danger onClick={() => move(discard)}>Discard</Button>
    </Dialog>}
  </div>
}
