import { useEffect, useRef, useState } from 'react'
import { Button } from 'antd'
import { acknowledge, inbox, type Notice } from '../client/hub'
import { notifyWindows, watchWindows } from '../client/windows'
import { Dialog } from '../components/Controls'

export function Inbox({ version }: { version: string }) {
  const [items, setItems] = useState<Notice[]>()
  const [open, show] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const [epoch, refresh] = useState(0)
  const seen = useRef(new Set<string>())
  useEffect(() => {
    if (busy) return
    let request = 0
    async function check() {
      const ticket = ++request
      try {
        const next = await inbox(version)
        if (ticket !== request) return
        setUnavailable(false)
        setItems(next)
        if (!document.querySelector('dialog[open]') &&
          next.some(item => item.type === 'dialogNotice' && !seen.current.has(item.id))) show(true)
      } catch {
        if (ticket === request) setUnavailable(true)
      }
    }
    void check()
    const timer = window.setInterval(check, 30000)
    window.addEventListener('focus', check)
    const stop = watchWindows(change => { if (change === 'messages') void check() })
    return () => { request++; stop(); clearInterval(timer); window.removeEventListener('focus', check) }
  }, [version, busy, epoch])

  function dismiss() {
    items?.forEach(item => seen.current.add(item.id))
    show(false)
  }
  async function confirm(id: string) {
    setBusy(true)
    fail('')
    try {
      await acknowledge(version, id)
      setItems(list => list?.filter(item => item.id !== id))
      notifyWindows('messages')
    } catch { fail('Unable to acknowledge the message. Try again.') }
    finally { setBusy(false) }
  }
  const warning = error || (unavailable ? 'Unable to check messages.' : '')
  return <>
    <Button onClick={() => show(true)}>Messages{items?.length ? ' (' + items.length + ')' : ''}</Button>
    {!open && warning && <span role="alert">{warning}</span>}
    {open && <Dialog title="Messages" close={dismiss}>
      {warning && <div role="alert">{warning} <Button onClick={() => { fail(''); refresh(n => n + 1) }}>Retry</Button></div>}
      {!items ? !unavailable && <p role="status">Checking messages…</p> : !items.length ? <p role="status">No messages.</p>
        : items.map(item => <div key={item.id} className="toolbar">
          <p>{item.text}</p>
          <Button disabled={busy} onClick={() => void confirm(item.id)}>Acknowledge</Button>
        </div>)}
    </Dialog>}
  </>
}
