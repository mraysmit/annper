import { useState, type FormEvent } from 'react'
import { Button } from 'antd'
import { SearchOutlined } from '@ant-design/icons'
import { z } from 'zod'
import { diagnoseSave, RequestError } from '../client/hub'

export function SaveLookup() {
  const [reference, setReference] = useState('')
  const [result, setResult] = useState<Awaited<ReturnType<typeof diagnoseSave>>>()
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  async function search(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setResult(undefined)
    fail('')
    const id = z.guid().safeParse(reference.trim())
    if (!id.success) { fail('Enter a valid correlation ID.'); return }
    setBusy(true)
    try {
      setResult(await diagnoseSave(id.data))
    } catch (reason) {
      fail(reason instanceof RequestError ? reason.message : 'Unable to check saves. Try again.')
    } finally { setBusy(false) }
  }
  return <div className="section">
    <h3>Find a save</h3>
    <form className="toolbar" role="search" aria-label="Find a save" onSubmit={search}>
      <label>Correlation ID<input type="search" size={38} required disabled={busy} autoComplete="off"
        value={reference} onChange={event => { setReference(event.target.value); setResult(undefined); fail('') }} /></label>
      <Button htmlType="submit" loading={busy} icon={<SearchOutlined aria-hidden />}>Search</Button>
      <span>Each search is recorded in the audit log.</span>
    </form>
    {busy && <p role="status">Checking saves…</p>}
    {error && <p role="alert">{error}</p>}
    {result && (!result.saves.length ? <p role="status">No matching saves.</p> : <>
      <p role="status">Provider {result.provider} · {result.more ? 'Latest 20 saves' :
        result.saves.length + (result.saves.length === 1 ? ' save' : ' saves')}</p>
      <div className="scroll" role="region" aria-label="Matching saves" tabIndex={0}>
        <table><thead><tr><th>Operation</th><th>Outcome</th><th>Dataset</th><th>User reference</th>
          <th>Version</th><th>Accepted (UTC)</th><th>Duration (ms)</th><th>Checks</th><th>Refresh</th>
        </tr></thead><tbody>{result.saves.map(save => <tr key={save.operation}>
          <th scope="row">{save.operation}</th><td>{save.outcome}</td><td>{save.dataset}</td><td>{save.subjectRef}</td>
          <td>{save.version}</td><td>{save.acceptedAt}</td><td>{save.durationMs ?? '—'}</td>
          <td>{save.checks}</td><td>{save.delivery === 'ATTENTION' ? 'Needs review' :
            save.delivered ? 'Delivered' : save.delivery === 'PENDING' ? 'Pending' : '—'}</td>
        </tr>)}</tbody></table>
      </div>
      {result.saves.some(save => save.delivery === 'ATTENTION') && <p role="alert">
        Ask Operations to verify the original receipt and refresh event. Do not resubmit the save.
      </p>}
    </>)}
  </div>
}
