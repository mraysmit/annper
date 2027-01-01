import { useEffect, useRef, useState } from 'react'
import { Button } from 'antd'
import { BookOutlined, LogoutOutlined, RedoOutlined, ReloadOutlined, UndoOutlined } from '@ant-design/icons'
import { Dialog, EmptyState } from '../components/Controls'
import { watchActivity } from '../client'
import { studio, RequestError, type Studio as State, type StudioCommand, type Layout } from '../client/hub'
import { signOut } from '../client/signOut'
import { notifyWindows, watchWindows } from '../client/windows'
import { moveTab, useDraftProtection } from '../components/interaction'
import { SaveLookup } from './SaveLookup'
import { ScreenDesigner } from './ScreenDesigner'

type Role = NonNullable<StudioCommand['role']>
const titles: Record<Role, string> = {
  ADMIN: 'Platform administrator', CONFIGURATOR: 'Configurator', SECURITY: 'Security administrator',
  DATABASE: 'Database owner', SUPPORT: 'Support operator', INTEGRATION: 'Integration owner',
  REVIEW_LAYOUT: 'Approver · Layout', REVIEW_CONNECTION: 'Approver · Connection', REVIEW_SECURITY: 'Approver · Security',
}
type Operation = (title: string, body: StudioCommand) => void
type User = { subject: string; preferred: boolean; active: boolean; roles: { application: string; id: string }[]; overrides: unknown[] }
type Definition = {
  layout: Layout; connection: string; datasets: Record<string, Record<string, string | null>>
  policy: { users: User[]; screens: { id: string; options: Record<string, boolean> }[]
    roles: { id: string; active: boolean; grants: { screen: { id: string }; options: string[] }[] }[] }
}

function editKey(state: State) {
  return JSON.stringify([state.subject, [...state.roles].sort(), state.revision, state.draft?.generation, state.draft?.digest])
}

function confirmationKey(state: State) {
  return JSON.stringify([editKey(state), state.scheduledAt, state.draft?.reviews, state.grants, state.versions, state.impact])
}

function nextVersion(state: State) {
  return state.versions.reduce((number, v) => Math.max(number, v.number), 0) + 1
}

function Impact({ state }: { state: State }) {
  const { impact } = state
  if (!impact) return <p>Validate the draft to check changes to user access.</p>
  return <p>Application users · {impact.addedUsers} added · {impact.removedUsers} removed · {impact.changedUsers} changed</p>
}

function PublicationDetails({ state, command }: { state: State; command: StudioCommand }) {
  const { action, version } = command
  const current = state.versions.find(v => v.state === 'PUBLISHED')
  const target = state.versions.find(v => v.number === version)
  if (!action || !['publish','schedule','review','withdraw','rollback'].includes(action)) return null
  return <>
    <p className="reference">Operations Hub (ops) · {location.origin}</p>
    {action === 'withdraw' || action === 'rollback' ? <>
      <p className="reference">Version {version} · {target?.digest}</p>
      {action === 'withdraw'
        ? <p>Stop new work for all users. Admitted work can finish and its status remains available.
          {state.draft ? ' Keep the saved draft' : ' Copy this version into a new draft'} for fresh review in every area.</p>
        : <p>Restore version {version}, including its users, roles and permissions.
          {state.draft ? ' If access changes, this rollback is blocked to protect the saved draft.'
            : ' Changes to access require Security approval in a new draft.'} Other rollbacks take effect immediately.</p>}
      {state.scheduledAt && <p>This cancels the scheduled publication and clears all approvals for the saved draft.</p>}
    </> : <>
      <p>Draft {state.draft?.generation} · {current ? 'Replaces version ' + current.number : 'No active version'}
        {version && ' · Next version ' + version}</p>
      <p>Review scope · {state.draft?.areas.join(', ')}</p>
      <Impact state={state} />
    </>}
  </>
}

export function Studio() {
  useEffect(watchActivity, [])
  const [state, setState] = useState<State>()
  const [notice, inform] = useState('')
  const [error, fail] = useState('')
  const [pending, confirm] = useState<{ title: string; body: StudioCommand; key: string }>()
  const requestId = useRef(0)
  const submitting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [epoch, refresh] = useState(0)
  const [tab, select] = useState('')
  const panelRoot = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!tab) return
    const title = panelRoot.current?.querySelector<HTMLElement>('div:not([hidden]) > .section h3, :scope > .section h3, :scope > form h3')
    if (title) { title.tabIndex = -1; title.focus() }
  }, [tab])
  const [reason, explain] = useState('')
  const [when, setWhen] = useState('')
  const [signedIn, setSignedIn] = useState(false)
  useEffect(() => {
    let active = true
    async function load() {
      if (submitting.current) return
      const ticket = ++requestId.current
      try {
        const next = await studio()
        if (!active || ticket !== requestId.current) return
        setState(next)
        setSignedIn(true)
        fail('')
        confirm(current => current?.key === confirmationKey(next) ? current : undefined)
      } catch (e) {
        if (!active || ticket !== requestId.current) return
        setState(undefined)
        confirm(undefined)
        inform('')
        setSignedIn(e instanceof RequestError && e.status === 403)
        fail(e instanceof RequestError ? e.status === 401 ? '' : e.message : 'Unable to load Studio.')
      }
    }
    void load()
    const timer = window.setInterval(load, 30000)
    window.addEventListener('focus', load)
    const stop = watchWindows(change => { if (change === 'studio' || change === 'session') void load() })
    return () => { active = false; stop(); clearInterval(timer); window.removeEventListener('focus', load) }
  }, [epoch])
  const logout = () => void signOut(true).catch(() => fail('Sign out failed'))
  if (!state) return <EmptyState icon={<BookOutlined aria-hidden />} title="No applications yet">
    <span>Applications you can configure or review will appear here.</span>
    {error && <span role="alert"> {error}</span>}<br />
    {signedIn ? <Button onClick={logout}>Sign out</Button> : <a href="/auth/login">Sign in</a>} · <a href="/workspace/">Workspace</a>
  </EmptyState>
  const available = [state.template && 'Application', state.roles.includes('ADMIN') && 'Studio access',
    state.roles.includes('SECURITY') && 'Sessions', state.roles.includes('SUPPORT') && 'Audit'].filter((value): value is string => !!value)
  const active = available.includes(tab) ? tab : available[0]
  const selectedGrant = pending?.body.grantId && state.grants.find(grant => grant.grantId === pending.body.grantId)
  const request: Operation = (title, body) => {
    explain('')
    setWhen('')
    fail('')
    inform('')
    confirm({ title, key: confirmationKey(state), body: { revision: state.revision, generation: state.draft?.generation, digest: state.draft?.digest, ...body } })
  }
  async function execute() {
    if (!pending || !state || submitting.current || !reason.trim() || pending.key !== confirmationKey(state)) return
    submitting.current = true
    ++requestId.current
    setBusy(true)
    try {
      const result = await studio({ ...pending.body, reason: reason.trim(),
        scheduledAt: pending.body.action === 'schedule' ? new Date(when + 'Z').toISOString() : pending.body.scheduledAt })
      setState(result)
      notifyWindows('studio')
      inform(pending.body.action === 'rollback' && result.draft && pending.body.revision === result.revision
        ? 'Restored to a draft. Review access changes before publishing.'
        : pending.body.action === 'withdraw' ? 'Application withdrawn. Review all areas before publishing a new version.'
        : pending.title + ' completed.')
      confirm(undefined)
      fail('')
      refresh(n => n + 1)
    } catch (e) {
      confirm(undefined)
      fail(e instanceof RequestError ? e.message : 'Unable to confirm the result. Refresh before trying again.')
      if (e instanceof RequestError && [401, 403].includes(e.status)) {
        setState(undefined)
        setSignedIn(e.status === 403)
      }
    } finally { submitting.current = false; setBusy(false) }
  }
  return <div className="workbench">
    <div className="toolbar"><h2>Studio</h2><a href="/workspace/">Workspace</a>
      <Button icon={<ReloadOutlined aria-hidden />} onClick={() => refresh(n => n + 1)}>Refresh</Button>
      <Button icon={<LogoutOutlined aria-hidden />} onClick={logout}>Sign out</Button></div>
    {notice && <p role="status" className="notice">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    <section className="card" key={state.subject}>
      <div className="tabs" onKeyDown={moveTab}>{available.map(name => <button key={name} className="tab" aria-pressed={active === name}
        onClick={() => select(name)}>{name}</button>)}</div>
      <div ref={panelRoot}>
      {state.template && <div hidden={active !== 'Application'}><Application key={editKey(state)}
        state={state} request={request} /></div>}
      {active === 'Studio access' && <Administration state={state} request={request} />}
      {active === 'Sessions' && <Target request={request} sessions />}
      {active === 'Audit' && <SaveLookup />}
      {active === 'Audit' && <div className="section"><h3>Recent activity</h3>
        <div className="scroll" role="region" aria-label="Recent activity" tabIndex={0}>
        <table><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Details</th><th>Reason</th></tr></thead>
          <tbody>{state.history.map((item,i) => <tr key={i}><td>{item.time}</td><td>{item.actor}</td><td>{item.action}</td>
            <td>{item.detail}</td><td>{item.reason}</td></tr>)}</tbody></table></div></div>}
      {!active && <p className="section">No actions are available for your current roles.</p>}
      </div>
    </section>
    {pending && <Dialog title={pending.title} close={() => { if (!busy) confirm(undefined) }} cancelLabel="Cancel">
      <form className="detail" onSubmit={e => { e.preventDefault(); void execute() }}>
        {pending.body.subject && <p>{pending.body.subject} {pending.body.role && titles[pending.body.role]}</p>}
        {selectedGrant && <p>Proposed by {selectedGrant.proposer} · {selectedGrant.proposalReason}</p>}
        <PublicationDetails state={state} command={pending.body} />
        {pending.body.digest && <p className="reference">Draft definition {pending.body.digest}</p>}
        {pending.body.action === 'schedule' && <label>Publish at (UTC)
          <input required type="datetime-local" step="1" value={when} onChange={e => setWhen(e.target.value)} /></label>}
        {pending.body.scheduledAt && <p>Scheduled for {pending.body.scheduledAt}</p>}
        <label>Reason<textarea required maxLength={500} value={reason} onChange={e => explain(e.target.value)} /></label>
        {busy && pending.body.action === 'validate' && <p role="status">Validating</p>}
        <div className="formActions"><Button type="primary" danger={pending.body.action === 'withdraw'}
          disabled={!reason.trim()} htmlType="submit" loading={busy}>Confirm</Button></div>
      </form>
    </Dialog>}
  </div>
}

function Target({ request, sessions = false }: { request: Operation; sessions?: boolean }) {
  const [subject, setSubject] = useState('')
  const [role, setRole] = useState<Role>('CONFIGURATOR')
  const title = sessions ? 'End sessions' : 'Propose grant'
  return <form className="section" onSubmit={e => {
    e.preventDefault()
    request(title, { action: sessions ? 'terminate' : 'propose', subject: subject.trim(), role: sessions ? undefined : role })
  }}>
    <h3>{sessions ? 'End all sessions for a user' : 'Grant a Studio role'}</h3>
    <div className="formGrid">
      <label>Subject<input required maxLength={255} value={subject} onChange={e => setSubject(e.target.value)} /></label>
      {!sessions && <label>Role<select value={role} onChange={e => setRole(e.target.value as Role)}>
        {Object.entries(titles).map(([id,title]) => <option key={id} value={id}>{title}</option>)}</select></label>}
      <Button htmlType="submit" type="primary" danger={sessions} disabled={!subject.trim()}>{title}</Button>
    </div>
  </form>
}

function Administration({ state, request }: { state: State; request: Operation }) {
  return <><Target request={request} /><div className="section">
    <h3>Role grants</h3>
    {!state.grants.length ? <p>No grants yet.</p> : <div className="scroll"><table>
      <thead><tr><th>Subject</th><th>Role</th><th>Proposed by</th><th>Proposal reason</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>{state.grants.map(grant => {
        const target = { subject: grant.subject, role: grant.role as Role, grantId: grant.grantId }
        return <tr key={grant.grantId}><td>{grant.subject}</td><td>{titles[target.role]}</td>
          <td>{grant.proposer}</td><td>{grant.proposalReason}</td><td>{grant.approver ? 'Active' : 'Pending'}</td>
          <td><div className="toolbar">{grant.subject !== state.subject && <>
            {!grant.approver && grant.proposer !== state.subject && <>
              <Button onClick={() => request('Approve grant', { ...target, action: 'approveGrant' })}>Approve</Button>
              <Button onClick={() => request('Reject grant', { ...target, action: 'rejectGrant' })}>Reject</Button>
            </>}
            <Button danger onClick={() => request('Revoke role', { ...target, action: 'revoke' })}>Revoke</Button>
          </>}</div></td></tr>
      })}</tbody></table></div>}
  </div></>
}

function Application({ state, request }: { state: State; request: Operation }) {
  const { draft, roles } = state
  const source = draft?.content ?? state.published ?? state.template!
  const [history, update] = useState(() => ({ past: [] as string[], current: JSON.stringify(JSON.parse(source)), future: [] as string[] }))
  const initial = useRef(history.current)
  const document: Definition = JSON.parse(history.current)
  const [subject, setSubject] = useState('')
  const [role, setRole] = useState('reader')
  const dirty = history.current !== initial.current
  useDraftProtection(dirty)
  const [panel, select] = useState('Screens')
  const change = (edit: () => void) => {
    edit()
    const current = JSON.stringify(document)
    if (current !== history.current) update({ past: [...history.past.slice(-29), history.current], current, future: [] })
  }
  const undo = () => {
    const current = history.past.at(-1)
    if (current) update({ past: history.past.slice(0, -1), current, future: [history.current, ...history.future] })
  }
  const redo = () => {
    const current = history.future[0]
    if (current) update({ past: [...history.past, history.current], current, future: history.future.slice(1) })
  }
  const configure = roles.includes('CONFIGURATOR')
  const security = roles.includes('SECURITY')
  const ready = draft && !!state.impact && draft.areas.length > 0 && draft.reviews.length === draft.areas.length &&
    draft.areas.every(area => draft.reviews.some(r => r.area === area)) &&
    new Set(draft.reviews.map(r => r.reviewer)).size === draft.areas.length &&
    !draft.reviews.some(r => draft.contributors.includes(r.reviewer) || state.subject === r.reviewer)
  const users = document.policy.users
  return <>
    <div className="section">
      <div className="toolbar"><h3>Operations Hub</h3>
        <span className="status">{dirty ? 'Unsaved changes' : draft ? 'Draft ' + draft.generation : state.published ? 'Published' : 'New application'}</span>
        {configure && !draft && <Button type="primary" onClick={() => request('Create draft', { action: 'create' })}>Create draft</Button>}
        {draft && (configure || security || roles.includes('DATABASE')) && <>
          <Button icon={<UndoOutlined aria-hidden />} disabled={!history.past.length} onClick={undo}>Undo</Button>
          <Button icon={<RedoOutlined aria-hidden />} disabled={!history.future.length} onClick={redo}>Redo</Button>
        </>}
        {draft && dirty && <Button type="primary" data-save-draft aria-keyshortcuts="Control+S Meta+S"
          onClick={() => request('Save draft', { action: 'save', document: JSON.stringify(document) })}>Save draft</Button>}
        {draft && configure && <>
          <Button disabled={dirty} onClick={() => request('Validate draft', { action: 'validate' })}>Validate</Button>
          {state.scheduledAt
            ? <Button disabled={dirty} onClick={() => request('Cancel schedule', { action: 'cancelSchedule', scheduledAt: state.scheduledAt! })}>Cancel schedule</Button>
            : <Button disabled={!ready || dirty} onClick={() => request('Schedule publication', { action: 'schedule', version: nextVersion(state) })}>Schedule</Button>}
          <Button type="primary" disabled={!ready || dirty || !!state.scheduledAt}
            onClick={() => request('Publish application', { action: 'publish', version: nextVersion(state) })}>Publish</Button>
        </>}
      </div>
      {state.scheduledAt && <p role="status">Scheduled for {state.scheduledAt}. Saving changes cancels this schedule.</p>}
      {draft && <p className="reference">Definition {draft.digest}</p>}
      {draft && !dirty && draft.areas.length > 0 && <div className="toolbar">
        <span className="status">{!state.impact ? 'Validation required' : ready ? 'Reviewed' : 'In review'}</span>
        <span>{draft.reviews.length} of {draft.areas.length} approvals</span>
        {configure && !state.scheduledAt && <span className="quiet">Publication requires a reason and a fresh validation check.</span>}
        {panel !== 'Review' && <Button onClick={() => select('Review')}>Check approvals</Button>}
      </div>}
      <div className="tabs" onKeyDown={moveTab}>{['Screens','Roles and users','Connection','Review','Versions'].map(name =>
        <button className="tab" key={name} aria-pressed={panel === name} onClick={() => select(name)}>{name}</button>)}</div>
      {panel === 'Screens' && document.layout && <ScreenDesigner layout={document.layout}
        preview={state.canPreview && draft && configure ? dirty ? 'dirty' : {
          revision: state.revision, generation: draft.generation, digest: draft.digest } : undefined}
        screens={document.policy.screens} editable={!!draft && configure} change={change} />}
      {panel === 'Roles and users' && <>
        <h3>Application roles</h3>
        {document.policy.roles.map(item => <details key={item.id}><summary>{item.id}</summary>
          <label className="check"><input type="checkbox" checked={item.active} disabled={!draft || !security}
            onChange={e => change(() => { item.active = e.target.checked })} />Active</label>
          {item.grants.map(grant => <div key={grant.screen.id}><strong>{grant.screen.id}</strong>
            <div className="fieldList">{Object.keys(document.policy.screens.find(s => s.id === grant.screen.id)!.options)
              .filter(option => item.id === 'editor' || !['Save','Edit','New','Delete','Add','Remove'].includes(option))
              .map(option => <label className="check" key={option}><input type="checkbox" disabled={!draft || !security}
                checked={grant.options.includes(option)} onChange={e => change(() => {
                  grant.options = e.target.checked ? [...grant.options, option] : grant.options.filter(value => value !== option)
                })} />{option}</label>)}</div>
          </div>)}
        </details>)}
        <h3>Application users</h3>
        {draft && security && <div className="formGrid"><label>Subject<input maxLength={255} value={subject} onChange={e => setSubject(e.target.value)} /></label>
          <label>Role<select value={role} onChange={e => setRole(e.target.value)}>
            {document.policy.roles.map(r => <option key={r.id}>{r.id}</option>)}</select></label>
          <Button disabled={!subject.trim() || users.some(u => u.subject === subject.trim())} onClick={() => {
            change(() => users.push({ subject: subject.trim(), roles: [{ application: 'ops', id: role }], active: true, preferred: true, overrides: [] }))
            setSubject('')
          }}>Add user</Button></div>}
        {users.map(user => <div className="toolbar" key={user.subject}><span className="reference">{user.subject}</span>
          <span>{user.roles.map(r => r.id).join(', ')}</span>
          <label className="check"><input type="checkbox" checked={user.active} disabled={!draft || !security}
            onChange={e => change(() => { user.active = e.target.checked })} />Active</label>
          {security && draft && <Button danger onClick={() => change(() => { document.policy.users = users.filter(u => u !== user) })}>Remove</Button>}
        </div>)}
      </>}
      {panel === 'Connection' && <>
        <h3>{document.connection}</h3>
        <p className="quiet">Only registered logical objects are available.</p>
        {Object.entries(document.datasets).map(([dataset,binding]) => <div className="detail" key={dataset}>
          <strong>{dataset}</strong><div className="formGrid">{Object.entries(binding).map(([field,value]) =>
            <label key={field}>{field}<input value={value ?? 'Read only'} disabled={!draft || !roles.includes('DATABASE') || value === null}
              onChange={e => change(() => { binding[field] = e.target.value })} /></label>)}</div>
        </div>)}
      </>}
      {panel === 'Review' && <>
        <h3>Required approvals</h3>
        {draft && (dirty ? <p>Save the draft to update the review scope and access changes.</p> : <Impact state={state} />)}
        {!draft?.areas.length && <p>No changes to review.</p>}
        {draft?.areas.map(area => {
          const signed = draft.reviews.find(r => r.area === area)
          return <div key={area} className="toolbar"><strong>{area}</strong>
            {signed ? <p>{signed.reviewer} · {signed.reason}</p> : <span>Pending</span>}
            {!signed && !dirty && state.impact && roles.includes('REVIEW_' + area) && !draft.contributors.includes(state.subject)
              && !draft.reviews.some(r => r.reviewer === state.subject) &&
              <Button onClick={() => request('Approve ' + area, { action: 'review', area })}>Approve</Button>}
          </div>
        })}
        {draft && <div className="formGrid"><div><h3>Published</h3><pre className="compare">{state.published
          ? JSON.stringify(JSON.parse(state.published), null, 2) : 'No publication'}</pre></div>
          <div><h3>Candidate</h3><pre className="compare">{JSON.stringify(document, null, 2)}</pre></div></div>}
      </>}
      {panel === 'Versions' && <>
        {!state.versions.length && <p>No published versions yet.</p>}
        {state.versions.map(version => <div className="detail" key={version.number}><strong>Version {version.number} · {version.state}</strong>
          <p className="reference">{version.digest}</p>
          {configure && version.state === 'PUBLISHED' &&
            <Button danger disabled={dirty} onClick={() => request('Withdraw application', { action: 'withdraw',
              version: version.number, scheduledAt: state.scheduledAt ?? undefined })}>Withdraw</Button>}
          {configure && (!draft || state.scheduledAt) && version.state === 'SUPERSEDED' &&
            <Button disabled={dirty} onClick={() => request('Roll back', { action: 'rollback', version: version.number,
              scheduledAt: state.scheduledAt ?? undefined })}>Roll back</Button>}
        </div>)}
      </>}
    </div>
  </>
}
