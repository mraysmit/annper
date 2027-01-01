import { useEffect, useRef, useState } from 'react'
import { Button } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import { salesRows, type Sale } from '../client/hub'
import { formatValue } from '../components/formatValue'
import type { RecordsProps } from './Records'

export function Sales({ screen, version, active, options, locale, refreshId, reattach }: RecordsProps) {
  const [data, show] = useState<Sale[]>()
  const [period, select] = useState('all')
  const [error, fail] = useState(false)
  const [revision, refresh] = useState(0)
  const loaded = useRef(0)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (active) heading.current?.focus() }, [active])
  useEffect(() => {
    if (!active) return
    let live = true
    show(undefined)
    fail(false)
    const requested = revision + refreshId
    salesRows(version, requested !== loaded.current).then(items => {
      if (live) { loaded.current = requested; show(items) }
    }).catch(() => { if (live) fail(true) })
    return () => { live = false }
  }, [active,version,revision,refreshId])
  const visible = period === 'all' ? data : data?.slice(-Number(period))
  const format = formatValue(locale,{})
  return <div className="section">
    <div className="toolbar">
      <h3 ref={heading} tabIndex={-1}>{screen.title}</h3>
      {options.includes('Refresh') && <Button icon={<ReloadOutlined aria-hidden />} onClick={() => refresh(n => n+1)}>Refresh</Button>}
      {reattach ? <Button onClick={reattach}>Reattach</Button> : options.includes('Detach') &&
        <a target="_blank" rel="noopener noreferrer" href="/workspace/?screen=sales&detached=1">Detach</a>}
    </div>
    {options.includes('Filter') && <div className="toolbar"><label>Period
      <select value={period} onChange={event => select(event.target.value)}>
        <option value="all">Year to date</option><option value="6">Last 6 months</option><option value="3">Last 3 months</option>
      </select></label></div>}
    {error ? <p role="alert">Unable to load sales.</p> : !visible ? <p role="status">Loading sales…</p> :
      !visible.length ? <p role="status">No sales found.</p> :
        <div className="scroll"><table aria-label="Actual against target">
          <thead><tr>{screen.fields.map(field => <th key={field.id} scope="col">{field.label}</th>)}</tr></thead>
          <tbody>{visible.map(row => <tr key={row.id}>{screen.fields.map(field => field.id === 'month'
            ? <th key={field.id} scope="row">{row.month}</th>
            : <td className="amount" key={field.id}>{format(field,row)}</td>)}</tr>)}</tbody>
        </table></div>}
  </div>
}
