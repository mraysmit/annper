import { useEffect, type KeyboardEvent } from 'react'

export function moveTab(event: KeyboardEvent<HTMLDivElement>) {
  const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return
  const position = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: buttons.length - 1 }
  if (!Object.hasOwn(position, event.key)) return
  event.preventDefault()
  const next = position[event.key as keyof typeof position]
  buttons[(next + buttons.length) % buttons.length]?.focus()
}

export function useDraftProtection(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
}
