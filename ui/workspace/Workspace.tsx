import { useEffect, useState } from 'react'
import { Button } from 'antd'
import { AppstoreOutlined, LogoutOutlined, ReloadOutlined } from '@ant-design/icons'
import { getSession, watchActivity, type Session } from '../client'
import { getLayout, lookupRows, recentOperations, RequestError, type Layout, type Row, type SaveStatus } from '../client/hub'
import { signOut } from '../client/signOut'
import { notifyWindows, watchWindows } from '../client/windows'
import { moveTab } from '../components/interaction'
import { Dialog, EmptyState } from '../components/Controls'
import { Records, type RecordsProps } from './Records'
import { Inventory } from './Inventory'
import { Hierarchy } from './Hierarchy'
import { Associations } from './Associations'
import { Sales } from './Sales'
import { Inbox } from './Inbox'

type Application = Session['applications'][number]
const lookupSources: Record<string, string[]> = {
  orders: ['customers', 'products'], customers: ['employees'],
  inventory: ['products'], associations: ['customers', 'products'],
}

export function Workspace() {
  useEffect(watchActivity, [])
  const [session, setSession] = useState<Session>()
  const [notice, setNotice] = useState('')
  const [denied, setDenied] = useState(false)
  useEffect(() => {
    let alive = true
    let request = 0
    async function check() {
      const ticket = ++request
      try {
        const reply = await getSession()
        if (!alive || ticket !== request) return
        setSession(reply.ok ? reply.session : undefined)
        setDenied(!reply.ok && reply.problem.status === 403)
        setNotice(reply.ok || reply.problem.status === 401 ? '' : reply.problem.detail)
      } catch {
        if (alive && ticket === request) {
          setSession(undefined)
          setNotice('Unable to check your session. Refresh to try again.')
        }
      }
    }
    void check()
    const timer = window.setInterval(check, 30000)
    window.addEventListener('focus', check)
    const stop = watchWindows(change => { if (change === 'studio' || change === 'session') void check() })
    return () => { alive = false; stop(); clearInterval(timer); window.removeEventListener('focus', check) }
  }, [])
  const app = session?.applications[0]
  if (!session || !app) return <><EmptyState icon={<AppstoreOutlined aria-hidden />} title="No applications yet">
    <span>Published applications you can use will appear here.</span>
    {notice && <span role="alert"> {notice}</span>}
    <br />{denied ? <Button onClick={() => void signOut(true).catch(() => setNotice('Sign out failed'))}>Sign out</Button>
      : <a href="/auth/login">Sign in</a>} · <a href="/studio/">Studio</a>
  </EmptyState>{denied && <div className="workbench"><History /></div>}</>
  return <Hub key={JSON.stringify([session.subject, app.id, app.definitionVersion, app.revision, app.screens])}
    app={app} locale={session.locale} />
}

const outcomes: Record<SaveStatus['outcome'], string> = {
  COMMITTED: 'Committed', IN_PROGRESS: 'In progress', UNKNOWN: 'Unconfirmed',
  REJECTED: 'Rejected', FAILED: 'Failed', CONFLICT: 'Conflict',
}

function History({ locale = 'en-GB' }: { locale?: string }) {
  const [open, show] = useState(false)
  const [epoch, refresh] = useState(0)
  const [history, setHistory] = useState<SaveStatus[]>()
  const [error, fail] = useState('')
  useEffect(() => {
    if (!open) return
    let active = true
    setHistory(undefined)
    fail('')
    recentOperations().then(items => { if (active) setHistory(items) }).catch(reason => {
      if (active) fail(reason instanceof RequestError ? reason.message : 'Unable to check operations.')
    })
    return () => { active = false }
  }, [open, epoch])
  return <>
    <Button onClick={() => show(true)}>Recent operations</Button>
    {open && <Dialog title="Recent operations" close={() => { show(false); setHistory(undefined) }}>
      <div className="toolbar"><h3>Last 20 saves</h3>
        <Button onClick={() => refresh(n => n + 1)} icon={<ReloadOutlined aria-hidden />}>Check status</Button></div>
      {error ? <p role="alert">{error}</p> : !history ? <p role="status">Checking operations…</p>
        : !history.length ? <p role="status">No recent operations.</p> : <>
          {history.some(item => ['IN_PROGRESS', 'UNKNOWN'].includes(item.outcome)) &&
            <p role="alert">Wait for confirmation before saving again. Give support the operation reference if the status stays unresolved.</p>}
          <div className="scroll"><table><thead><tr><th>Operation</th><th>Status</th><th>Refresh</th><th>Started (UTC)</th></tr></thead>
            <tbody>{history.map(item => <tr key={item.operation}>
              <td>{({ inventory: 'Inventory', orders: 'Orders', customers: 'Customers', associations: 'Customer products' })[item.dataset]}<div className="reference">{item.operation}</div></td>
              <td>{outcomes[item.outcome]}</td>
              <td>{({ PENDING: 'Pending', DELIVERED: 'Delivered', ATTENTION: 'Contact support', NONE: '—' })[item.delivery ?? 'NONE']}</td>
              <td>{new Date(item.acceptedAt).toLocaleString(locale, { timeZone: 'UTC' })}</td>
            </tr>)}</tbody></table></div>
        </>}
    </Dialog>}
  </>
}

function Tab(props: Omit<RecordsProps, 'lookups'>) {
  const { screen, version, refreshId, active } = props
  const [lookups, setLookups] = useState<Record<string, Row[]>>()
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!active) return
    let alive = true
    const sources = lookupSources[screen.id] ?? []
    Promise.all(sources.map(async name => [name, await lookupRows(name, version)] as const))
      .then(entries => {
        if (alive) { setLookups(Object.fromEntries(entries)); setError('') }
      }).catch(reason => {
        if (alive) setError(reason instanceof RequestError ? reason.message : 'Unable to load choices.')
      })
    return () => { alive = false }
  }, [active, screen.id, version, refreshId, attempt])
  const View = screen.type === 'masterDetail' ? Inventory : screen.type === 'treeDetail' ? Hierarchy :
    screen.type === 'junction' ? Associations : screen.type === 'chart' ? Sales : Records
  return <div hidden={!active}>
    {error && <div role="alert">{error} <Button icon={<ReloadOutlined aria-hidden />} onClick={() => retry(attempt + 1)}>Retry</Button></div>}
    {lookups && <View {...props} lookups={lookups} />}
  </div>
}

function Hub({ app, locale }: { app: Application; locale: string }) {
  const [loaded, setLoaded] = useState<Layout>()
  const [error, setError] = useState('')
  const [revision, refresh] = useState(0)
  const [selected, select] = useState(new URLSearchParams(location.search).get('screen') ?? 'orders')
  const [standalone, setStandalone] = useState(new URLSearchParams(location.search).get('detached') === '1')
  useEffect(() => watchWindows(change => { if (change === 'records') refresh(n => n + 1) }), [])
  useEffect(() => {
    let alive = true
    const version = app.definitionVersion
    getLayout(version)
      .then(layout => {
        if (alive) { setLoaded(layout); setError('') }
      }).catch(reason => {
        if (!alive) return
        setLoaded(undefined)
        setError(reason instanceof RequestError ? reason.message : 'Unable to load Operations Hub.')
      })
    return () => { alive = false }
  }, [app.definitionVersion, revision])
  const screens = loaded?.screens.filter(item => app.screens.some(s => s.id === item.id)) ?? []
  const screen = screens.find(item => item.id === selected) ?? screens[0]
  const detached = standalone && app.screens.some(s => s.id === selected && s.options.includes('Detach'))
  function switchScreen(id: string) {
    select(id)
    const url = new URL(location.href)
    url.searchParams.set('screen', id)
    url.searchParams.delete('detached')
    setStandalone(false)
    window.history.replaceState(window.history.state, '', url)
  }
  return <div className="workbench">
    <div className="toolbar"><h2>Operations Hub</h2><a href="/studio/">Studio</a>
      <Inbox version={app.definitionVersion} />
      <History locale={locale} />
      <Button icon={<LogoutOutlined />} onClick={() => void signOut(true).catch(() => setError('Sign out failed'))}>Sign out</Button>
    </div>
    {error && <div role="alert">{error} <Button icon={<ReloadOutlined aria-hidden />} onClick={() => refresh(revision + 1)}>Retry</Button></div>}
    {!loaded && !error && <p aria-live="polite">Loading Operations Hub…</p>}
    {loaded && screen && <section className="card">
      {!detached && <div className="tabs" onKeyDown={moveTab}>{screens.map(item => <button key={item.id} className="tab"
        aria-pressed={item.id === screen.id} onClick={() => switchScreen(item.id)}>{item.title}</button>)}</div>}
      {screens.map(item => <Tab key={item.id} screen={item} layout={loaded} locale={locale}
          reattach={detached ? () => switchScreen(item.id) : undefined}
          active={screen.id === item.id} refreshId={revision} version={app.definitionVersion}
          options={app.screens.find(s => s.id === item.id)?.options ?? []}
          changed={saved => { refresh(n => n + 1); if (saved) notifyWindows('records') }} />)}
    </section>}
  </div>
}
