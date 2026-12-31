import { useEffect, useRef, useState } from 'react'
import { Button } from 'antd'
import { ReloadOutlined, SaveOutlined } from '@ant-design/icons'
import { checkSave, customerProducts, RequestError, saveRows, type Association, type Batch } from '../client/hub'
import { Dialog } from '../components/Controls'
import { useDraftProtection } from '../components/interaction'
import type { RecordsProps } from './Records'

export function Associations({ screen, version, active, lookups, options, changed, refreshId, reattach }: RecordsProps) {
  const customers = lookups.customers?.filter(item => item.active) ?? []
  const [customer, select] = useState(() => {
    const requested = new URLSearchParams(location.search).get('customer')
    return String(customers.find(item => item.id === requested)?.id ?? customers[0]?.id ?? '')
  })
  const [data, show] = useState<Association[]>()
  const [changes, edit] = useState(new Set<string>())
  const [discard, ask] = useState<string>()
  const [pending, hold] = useState<Batch>()
  const [busy, saving] = useState(false)
  const [conflict, block] = useState(false)
  const [error, fail] = useState('')
  const [notice, inform] = useState('')
  const [revision, refresh] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const dirty = changes.size > 0
  const locked = busy || !!pending
  const allowed = (action: string) => options.includes(action)
  const canChange = (row: Association) => allowed('Save') && allowed(row.linked ? 'Remove' : 'Add')
  useDraftProtection(dirty)
  useEffect(() => { if (active) heading.current?.focus() }, [active])
  useEffect(() => {
    if (!active || !customer || dirty || locked) return
    let live = true
    show(undefined)
    fail('')
    customerProducts(version, customer).then(items => { if (live) show(items) })
      .catch(() => { if (live) fail('Unable to load customer products.') })
    return () => { live = false }
  }, [active,customer,dirty,locked,revision,refreshId,version])
  function move(to: string) {
    ask(undefined)
    edit(new Set())
    block(false)
    show(undefined)
    inform('')
    select(to)
    refresh(n => n+1)
  }
  function toggle(row: Association) {
    const next = new Set(changes)
    if (!next.delete(row.id)) next.add(row.id)
    edit(next)
    inform('')
    fail('')
  }
  async function save() {
    const edits = data?.filter(row => changes.has(row.id))
    if (busy || conflict || !edits?.length || edits.length > 100 || !edits.every(canChange)) return
    const batch = pending ?? { definitionVersion: version, key: crypto.randomUUID(),
      changes: edits.map(row => ({ action: 'UPDATE', id: row.id, version: row.version, fields: { linked: !row.linked } })) }
    saving(true)
    fail('')
    try {
      const result = pending ? await checkSave(screen.id,batch) : await saveRows(screen.id,batch,crypto.randomUUID())
      if (result.outcome === 'UNKNOWN' || result.outcome === 'IN_PROGRESS') hold(batch)
      else {
        hold(undefined)
        if (result.outcome === 'COMMITTED') {
          edit(new Set())
          inform('Customer products saved. Reference ' + result.operation)
          changed(true)
        } else if (result.outcome === 'CONFLICT') {
          block(true)
          fail('Customer products changed. No changes were saved. Reload the current links before editing again.')
        } else fail('No changes were saved. Reference ' + result.operation)
      }
    } catch (reason) {
      if (!pending && reason instanceof RequestError && reason.status < 500) fail(reason.message)
      else hold(batch)
    } finally { saving(false) }
  }
  return <div className="section">
    <div className="toolbar">
      <h3 ref={heading} tabIndex={-1}>{screen.title}</h3>
      {allowed('Refresh') && <Button icon={<ReloadOutlined aria-hidden />} disabled={locked}
        onClick={() => dirty ? ask(customer) : move(customer)}>Refresh</Button>}
      {reattach ? <Button onClick={reattach}>Reattach</Button> : allowed('Detach') && !dirty &&
        <a href={'/workspace/?screen=associations&detached=1&customer=' + encodeURIComponent(customer)}
          target="_blank" rel="noopener noreferrer">Detach</a>}
      {dirty && !pending && <Button disabled={busy} onClick={() => ask(customer)}>Discard changes</Button>}
      {allowed('Save') && <Button type="primary" icon={<SaveOutlined aria-hidden />} disabled={!dirty || conflict || changes.size > 100}
        loading={busy} onClick={save}>{pending ? 'Check status' : 'Save'}</Button>}
    </div>
    <div className="toolbar">
      <label>{screen.fields.find(field => field.id === 'customer')?.label}
        <select value={customer} disabled={locked} onChange={event => dirty ? ask(event.target.value) : move(event.target.value)}>
          {customers.map(row => <option key={String(row.id)} value={String(row.id)}>{row.name}</option>)}
        </select>
      </label>
    </div>
    {error && <p role="alert">{error}</p>}
    {pending && <p role="alert">Save unconfirmed. Check status before making further changes.</p>}
    {notice && <p role="status">{notice}</p>}
    {changes.size > 100 && <p role="alert">Change at most 100 products in one save.</p>}
    {!customer ? <p>No active customers.</p> : !data ? !error && <p role="status">Loading customer products…</p> :
      !data.length ? <p role="status">No products found.</p> :
        <div className="scroll"><table aria-label={screen.title}>
          <thead><tr>{screen.fields.filter(field => field.id !== 'customer').map(field =>
            <th key={field.id} scope="col">{field.label}</th>)}</tr></thead>
          <tbody>{data.map(row => {
            const name = String(lookups.products?.find(p => p.id === row.product)?.name ?? row.product)
            return <tr key={row.id}>{screen.fields.filter(field => field.id !== 'customer').map(field =>
              field.id === 'product' ? <th key={field.id} scope="row">{name}</th> :
                <td key={field.id}><input type="checkbox" aria-label={field.label + ' · ' + name}
                  checked={row.linked !== changes.has(row.id)} disabled={locked || conflict || !canChange(row)}
                  onChange={() => toggle(row)} /></td>)}</tr>
          })}</tbody>
        </table></div>}
    {discard && <Dialog title="Discard product changes?" close={() => ask(undefined)} cancelLabel="Cancel">
      <p>Unsaved links for this customer will be lost.</p>
      <Button danger onClick={() => move(discard)}>Discard</Button>
    </Dialog>}
  </div>
}
