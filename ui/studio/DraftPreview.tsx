import { useState } from 'react'
import { Button } from 'antd'
import { CaretRightOutlined } from '@ant-design/icons'
import { previewDraft, RequestError, type PreviewTarget, type Screen } from '../client/hub'
import { formatValue } from '../components/formatValue'

const format = formatValue('en-GB', {})

export function DraftPreview({ target, screen }: { target: PreviewTarget; screen: Screen }) {
  const [role, choose] = useState<'reader' | 'editor'>('reader')
  const [result, show] = useState<Awaited<ReturnType<typeof previewDraft>>>()
  const [busy, loading] = useState(false)
  const [error, fail] = useState('')
  async function run() {
    if (busy) return
    show(undefined)
    fail('')
    loading(true)
    try {
      show(await previewDraft(target, screen.id, role))
    } catch (failure) {
      fail(failure instanceof RequestError ? failure.message : 'Unable to preview the draft. Try again.')
    } finally { loading(false) }
  }
  return <div className="detail">
    <div className="toolbar">
      <label>Preview role<select disabled={busy} value={role} onChange={event => {
        choose(event.target.value === 'reader' ? 'reader' : 'editor')
        show(undefined)
        fail('')
      }}><option value="reader">Reader</option><option value="editor">Editor</option></select></label>
      <Button type="primary" icon={<CaretRightOutlined aria-hidden />} loading={busy} onClick={run}>Preview screen</Button>
    </div>
    <p className="quiet">Synthetic EU records · Read only</p>
    {busy && <p role="status">Preparing preview…</p>}
    {error && <p role="alert">{error}</p>}
    {result && (!result.active ? <p role="status">This role is inactive.</p> : <>
      <p role="status">{screen.title} · {result.rows.length === 1 ? '1 sample record' : result.rows.length + ' sample records'}</p>
      <p className="quiet">Display options · {result.options.join(', ') || 'None'}</p>
      {screen.type !== 'field'
        ? <div className="scroll" role="region" aria-label={'Sample ' + screen.id} tabIndex={0}>
          <table><thead><tr>{result.fields.map(field => <th key={field.id} scope="col">{field.label}</th>)}</tr></thead>
            <tbody>{result.rows.map(sample => <tr key={String(sample.id)}>{result.fields.map(field =>
              <td key={field.id}>{format(field, sample)}</td>)}</tr>)}</tbody></table>
        </div>
        : result.rows.map(sample => <dl className="detail" aria-label="Sample customer" key={String(sample.id)}>
          {result.fields.map(field => <div key={field.id}><dt className="quiet">{field.label}</dt>
            <dd>{format(field, sample)}</dd></div>)}
        </dl>)}
    </>)}
  </div>
}
