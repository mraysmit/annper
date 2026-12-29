// @vitest-environment node
import { expect, test } from 'vitest'
import { notifyWindows, watchWindows } from '../client/windows'

test('windows share invalidations only, ignore unexpected events and remove closed listeners', async () => {
  const peer = new BroadcastChannel('annper:refresh')
  const received: string[] = []
  const stop = watchWindows(change => received.push(change))
  try {
    const reply = new Promise<unknown>(resolve => { peer.onmessage = event => resolve(event.data) })
    notifyWindows('records')
    expect(await reply).toBe('records')
    expect(received).toEqual([])
    const event = new Promise<string>(resolve => {
      const unsubscribe = watchWindows(change => { unsubscribe(); resolve(change) })
    })
    peer.postMessage({ subject: 'foreign' })
    peer.postMessage('studio')
    expect(await event).toBe('studio')
    expect(received).toEqual(['studio'])
  } finally { stop(); peer.close() }
})
