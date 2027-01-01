import { notifyWindows } from './windows'
import { setReadScope } from './representations'

/** Both shells default to no-referrer. Supply only the origin for the host's logout check. */
export async function signOut(provider = false) {
  setReadScope()
  const response = await fetch(new URL('/auth/logout', location.origin), {
    method: 'POST',
    mode: 'same-origin',
    credentials: 'same-origin',
    referrerPolicy: 'origin',
    headers: { 'X-Annper-CSRF': 'logout', 'X-Annper-Provider': provider ? 'end' : 'local' },
    redirect: 'error',
    cache: 'no-store',
  })
  if (provider && response.status === 200) {
    const endpoint = new URL((await response.json()).location)
    if (endpoint.protocol !== 'https:' && endpoint.hostname !== '127.0.0.1') throw new Error('Invalid sign-out URL')
    notifyWindows('session')
    location.replace(endpoint.href)
    return
  }
  if (response.status !== 204) throw new Error('Sign out failed')
  notifyWindows('session')
  if (provider) location.replace('/workspace/')
}
