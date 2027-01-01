import { useCallback, useEffect, useRef, useState } from 'react'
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
  const request = useRef(0)
  const cancelCheck = useCallback(() => { request.current++ }, [])
  const interrupt = useCallback(() => {
    cancelCheck()
    setNotice('Connection interrupted. Reconnect to continue.')
  }, [cancelCheck])
  const check = useCallback(async () => {
    const ticket = ++request.current
    try {
      const reply = await getSession()
      if (ticket !== request.current) return
      if (!reply.ok && reply.problem.status === 503) { interrupt(); return }
      setSession(reply.ok ? reply.session : undefined)
      setDenied(!reply.ok && reply.problem.status === 403)
      setNotice(reply.ok || reply.problem.status === 401 ? '' : reply.problem.detail)
    } catch { if (ticket === request.current) interrupt() }
  }, [interrupt])
  const refused = useCallback((reason: RequestError) => {
    if (reason.status === 409) { void check(); return }
    if (reason.status === 401 || reason.status === 403) {
      cancelCheck()
      setSession(undefined)
      setDenied(reason.status === 403)
      setNotice(reason.message)
    }
  }, [check, cancelCheck])
  useEffect(() => {
    void check()
    const timer = window.setInterval(check, 30000)
    window.addEventListener('focus', check)
    window.addEventListener('online', check)
    window.addEventListener('offline', interrupt)
    const stop = watchWindows(change => { if (change === 'studio' || change === 'session') void check() })
    return () => {
      cancelCheck()
      stop()
      clearInterval(timer)
      window.removeEventListener('focus', check)
      window.removeEventListener('online', check)
      window.removeEventListener('offline', interrupt)
    }
  }, [check, cancelCheck, interrupt])
  const app = session?.applications[0]
  if (!session || !app) return <><EmptyState icon={<AppstoreOutlined aria-hidden />} title="No applications yet">
    <span>Published applications you can use will appear here.</span>
    {notice && <span role="alert"> {notice}</span>}
    <br />{denied ? <Button onClick={() => void signOut(true).catch(() => setNotice('Sign out failed'))}>Sign out</Button>
      : <a href="/auth/login">Sign in</a>} · <a href="/studio/">Studio</a>
  </EmptyState>{denied && <div className="workbench"><History /></div>}</>
  // A grant or identity change discards all protected state. A new publication is checked in place.
  return <Hub key={JSON.stringify([session.subject, app.id, app.screens])}
    app={app} locale={session.locale} refused={refused} interrupted={notice} retry={check} />
}

const outcomes: Record<SaveStatus['outcome'], string> = {
  COMMITTED: 'Committed', IN_PROGRESS: 'In progress', UNKNOWN: 'Unconfirmed',
  REJECTED: 'Rejected', FAILED: 'Failed', CONFLICT: 'Conflict',
}

function History({ locale = 'en-GB', onStatus, refused }: {
  locale?: string; onStatus?: (items: SaveStatus[]) => void; refused?: (reason: RequestError) => void
}) {
  const [open, show] = useState(false)
  const [epoch, refresh] = useState(0)
  const [history, setHistory] = useState<SaveStatus[]>()
  const [error, fail] = useState('')
  const started = useRef(false)
  useEffect(() => {
    if (!open && (!onStatus || started.current)) return
    let active = true
    setHistory(undefined)
    fail('')
    recentOperations().then(items => {
      if (active) { started.current = true; setHistory(items); onStatus?.(items) }
    }).catch(reason => {
      if (!active) return
      if (reason instanceof RequestError) refused?.(reason)
      fail(reason instanceof RequestError ? reason.message : 'Unable to check operations.')
    })
    return () => { active = false }
  }, [open, epoch, onStatus, refused])
  return <>
    <Button onClick={() => show(true)}>Recent operations</Button>
    {!open && error && <span role="alert">{error} Open Recent operations to retry.</span>}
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
  const { screen, version, refreshId, active, suspended, refused } = props
  const [labels, setLabels] = useState<{ version: string; lookups: Record<string, Row[]> }>()
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  const previous = useRef(0)
  useEffect(() => {
    if (!active || suspended) return
    let alive = true
    const force = previous.current !== refreshId || attempt > 0
    previous.current = refreshId
    const sources = lookupSources[screen.id] ?? []
    Promise.all(sources.map(async name => [name, await lookupRows(name, version, force)] as const))
      .then(entries => {
        if (alive) { setLabels({ version, lookups: Object.fromEntries(entries) }); setError('') }
      }).catch(reason => {
        if (!alive) return
        if (reason instanceof RequestError) refused?.(reason)
        setError(reason instanceof RequestError ? reason.message : 'Unable to load choices.')
      })
    return () => { alive = false }
  }, [active, screen.id, version, refreshId, attempt, refused, suspended])
  const View = screen.type === 'masterDetail' ? Inventory : screen.type === 'treeDetail' ? Hierarchy :
    screen.type === 'junction' ? Associations : screen.type === 'chart' ? Sales : Records
  return <div hidden={!active}>
    {!suspended && !error && labels?.version !== version && <p role="status">Loading {screen.title}…</p>}
    {error && <div role="alert">{error} <Button icon={<ReloadOutlined aria-hidden />} onClick={() => retry(attempt + 1)}>Retry</Button></div>}
    {labels && <View {...props} lookups={labels.lookups}
      suspended={suspended || labels.version !== version || !!error} />}
  </div>
}

function Hub({ app, locale, refused, interrupted, retry }: {
  app: Application; locale: string; refused: (reason: RequestError) => void; interrupted: string; retry: () => void
}) {
  const [loaded, setLoaded] = useState<{ version: string; layout: Layout }>()
  const [operations, setOperations] = useState<SaveStatus[]>()
  const [error, setError] = useState('')
  const [revision, refresh] = useState(0)
  const [selected, select] = useState(new URLSearchParams(location.search).get('screen') ?? 'orders')
  const [standalone, setStandalone] = useState(new URLSearchParams(location.search).get('detached') === '1')
  useEffect(() => watchWindows(change => { if (change === 'records') refresh(n => n + 1) }), [])
  useEffect(() => {
    if (interrupted) return
    let alive = true
    const version = app.definitionVersion
    getLayout(version, revision > 0)
      .then(layout => {
        if (alive) { setLoaded({ version, layout }); setError('') }
      }).catch(reason => {
        if (!alive) return
        if (reason instanceof RequestError) refused(reason)
        setError(reason instanceof RequestError ? reason.message : 'Unable to load Operations Hub.')
      })
    return () => { alive = false }
  }, [app.definitionVersion, app.revision, revision, refused, interrupted])
  const suspended = !!interrupted || loaded?.version !== app.definitionVersion
  const screens = loaded?.layout.screens.filter(item => app.screens.some(s => s.id === item.id)) ?? []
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
    {interrupted ? <div role="alert">{interrupted} <Button onClick={retry}>Retry</Button></div>
      : <div className="toolbar"><h2>Operations Hub</h2><a href="/studio/">Studio</a>
      <Inbox key={app.definitionVersion} version={app.definitionVersion} />
      <History locale={locale} onStatus={setOperations} refused={refused} />
      <Button icon={<LogoutOutlined />} onClick={() => void signOut(true).catch(() => setError('Sign out failed'))}>Sign out</Button>
    </div>}
    {!interrupted && error && <div role="alert">{error} <Button icon={<ReloadOutlined aria-hidden />} onClick={() => refresh(revision + 1)}>Retry</Button></div>}
    {!interrupted && suspended && !error && <p role="status">Loading Operations Hub…</p>}
    {loaded && screen && <section className="card" hidden={suspended}>
      {!detached && <div role="group" aria-label="Screens" className="tabs" onKeyDown={moveTab}>{screens.map(item => <button key={item.id} className="tab"
        aria-pressed={item.id === screen.id} onClick={() => switchScreen(item.id)}>{item.title}</button>)}</div>}
      {screens.map(item => {
        const records = item.type === 'grid' || item.type === 'field'
        if (suspended && !records) return null
        const blocked = !operations || operations.some(op => op.dataset === item.id &&
          (op.outcome === 'IN_PROGRESS' || op.outcome === 'UNKNOWN'))
        const options = app.screens.find(s => s.id === item.id)?.options ?? []
        return <Tab key={item.id} screen={item} layout={loaded.layout} locale={locale}
          reattach={detached ? () => switchScreen(item.id) : undefined}
          active={screen.id === item.id} refreshId={revision} version={app.definitionVersion}
          options={blocked && !records ? options.filter(name => name !== 'Save') : options}
          refused={refused} suspended={suspended} blocked={blocked}
          changed={saved => { refresh(n => n + 1); if (saved) notifyWindows('records') }} />
      })}
    </section>}
  </div>
}
