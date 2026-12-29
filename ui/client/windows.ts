// Hints only. Each window reads its own permissions and data from the host.
type Change = 'session' | 'records' | 'studio' | 'messages'
let current: BroadcastChannel | undefined
let subscribers = 0

function channel() {
  try { return new BroadcastChannel('annper:refresh') }
  catch { return undefined }
}

export function notifyWindows(change: Change) {
  const sender = current ?? channel()
  sender?.postMessage(change)
  if (!current) sender?.close()
}

export function watchWindows(refresh: (change: Change) => void) {
  const listener = current ??= channel()
  if (!listener) return () => {}
  subscribers++
  function receive({ data }: MessageEvent) {
    if (data === 'session' || data === 'records' || data === 'studio' || data === 'messages') refresh(data)
  }
  listener.addEventListener('message', receive)
  return () => {
    listener.removeEventListener('message', receive)
    if (--subscribers === 0) { listener.close(); current = undefined }
  }
}
