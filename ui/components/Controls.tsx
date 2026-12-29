import { CloseOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useId, useRef, useLayoutEffect, type ReactNode } from 'react'
import { messages } from './messages'

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <section className="card emptyState">
    {icon}
    <h2>{title}</h2>
    <p>{children}</p>
  </section>
}

type DialogProps = {
  cancelLabel?: string
  title: string
  palette?: boolean
  children: ReactNode
  close: () => void
}

/** Mount only while open. Native modal focus containment and restoration also apply to Escape. */
export function Dialog({ title, palette, children, close, cancelLabel }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useId()
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className={palette ? 'palette' : 'wide'}
    aria-label={palette ? title : undefined} aria-labelledby={palette ? undefined : heading}
    onCancel={event => { event.preventDefault(); close() }}>
    {!palette && <div className="dialogHead">
      <h2 id={heading}>{title}</h2>
      <button type="button" className="iconButton" aria-label={messages.close} onClick={close}>
        <CloseOutlined aria-hidden />
      </button>
    </div>}
    <div className="dialogBody">{children}</div>
    <div className="dialogFoot"><Button onClick={close}>{cancelLabel ?? messages.close}</Button></div>
  </dialog>
}
