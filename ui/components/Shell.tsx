import { AppstoreOutlined, QuestionCircleOutlined, RightOutlined, SearchOutlined } from '@ant-design/icons'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { Dialog } from './Controls'
import { messages as text } from './messages'

type ShellProps = {
  name: string
  skip: string
  help: string
  description: string
  children: ReactNode
}

function Search({ home, help, close, helpTitle }: { helpTitle: string; home: () => void; help: () => void; close: () => void }) {
  const [query, setQuery] = useState('')
  const matches = [
    { label: text.applications, icon: <AppstoreOutlined aria-hidden />, kind: text.page, select: home },
    { label: helpTitle, icon: <QuestionCircleOutlined aria-hidden />, kind: text.help, select: help },
  ].filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase()))

  return <Dialog title={text.search} palette close={close}>
    <input type="search" aria-label={text.prompt} placeholder={text.prompt + '…'} maxLength={200}
      value={query} onChange={event => setQuery(event.target.value)} />
    <div className="foundList">
      {matches.map(item => <button key={item.label} type="button" className="found" onClick={item.select}>
        {item.icon}<span><strong>{item.label}</strong><small>{item.kind}</small></span>
      </button>)}
      {!matches.length && <p role="status">{text.noMatches}</p>}
    </div>
  </Dialog>
}

export function Shell({ name, skip, help, description, children }: ShellProps) {
  const [panel, setPanel] = useState<'search' | 'help'>()
  const main = useRef<HTMLElement>(null)
  const navigate = useNavigate()
  const close = () => setPanel(undefined)
  const showHelp = () => setPanel('help')

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
      if (event.key.toLowerCase() === 's') {
        const save = document.querySelector<HTMLButtonElement>('[data-save-draft]')
        if (save && !save.closest('[hidden]')) {
          event.preventDefault()
          if (!event.repeat && !document.querySelector('dialog[open]')) save.click()
        }
        return
      }
      if (event.repeat || event.key.toLowerCase() !== 'k') return
      if (document.querySelector('dialog[open]')) return
      event.preventDefault()
      setPanel('search')
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])

  function home() {
    close()
    void navigate('/')
    requestAnimationFrame(() => main.current?.focus())
  }

  return <>
    <a className="skipLink" href="#main-content">{skip}</a>
    <nav className="sidebar" aria-label={text.navigation}>
      <div className="brand">
        <svg viewBox="0 0 30 32" fill="none" aria-hidden="true">
          <path d="M3 5v13c0 7 5 11 12 11s12-4 12-11V5" stroke="currentColor" strokeWidth="5" />
          <path d="M10 2v15c0 3 2 5 5 5s5-2 5-5V2" stroke="white" strokeWidth="3" />
        </svg>
        <span>annper</span>
      </div>
      <NavLink to="/" end className="navItem" title={text.applications} aria-label={text.applications}
        onClick={() => main.current?.focus()}>
        <AppstoreOutlined aria-hidden /><span>{text.applications}</span>
      </NavLink>
      <div className="sidebarEnd">
        <button type="button" className="navItem" title={help} aria-label={help} onClick={showHelp}>
          <QuestionCircleOutlined aria-hidden /><span>{help}</span>
        </button>
      </div>
    </nav>
    <div className="appBody">
      <header className="globalHeader">
        <div className="breadcrumb">annper <RightOutlined aria-hidden /><strong>{name}</strong></div>
        <button type="button" className="findButton" aria-label={text.find} title={text.find}
          aria-keyshortcuts="Control+K" onClick={() => setPanel('search')}>
          <span>{text.find}</span><SearchOutlined aria-hidden /><kbd aria-hidden>Ctrl K</kbd>
        </button>
      </header>
      <main id="main-content" ref={main} tabIndex={-1} aria-labelledby="page-title">
        <h1 id="page-title">{text.applications}</h1>
        {children}
      </main>
    </div>
    <div role="status" aria-live="polite" />
    {panel === 'search' && <Search helpTitle={help} home={home} help={showHelp} close={close} />}
    {panel === 'help' && <Dialog title={help} close={close}>
      <h3>{text.applications}</h3>
      <p>{description}</p>
      <h3>{text.keyboard}</h3>
      <p>{text.instructions}</p>
    </Dialog>}
  </>
}
