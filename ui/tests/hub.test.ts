// @vitest-environment node
import { createServer } from 'node:http'
import { expect, test } from 'vitest'
import { checkSave, getLayout, recentOperations, rows, saveRows, studio } from '../client/hub'
import { signOut } from '../client/signOut'

test('scoped paging, exact amounts, mutations, session termination and safe redirects over HTTP', async () => {
  const id = crypto.randomUUID()
  let cursor = 'O52'
  let endpoint = 'https://identity.example.test/end'
  let redirect = ''
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://localhost')
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('X-Correlation-ID', id)
    const send = (value: unknown) => res.end(JSON.stringify(value))
    if (url.pathname === '/auth/logout') {
      if (!endpoint) res.writeHead(204).end()
      else send({ location: endpoint })
    } else if (url.pathname.endsWith('/rows')) {
      const second = url.searchParams.get('after') === 'O52'
      send({ rows: [{ amount: second ? '0.00' : '12345678912345678.00' }], next: second && !cursor ? null : 'O52' })
    } else if (url.pathname.endsWith('/changes') && req.headers['x-annper-csrf'] === 'change') {
      send({ operation: id, rows: [{ id: 'O1', version: '2' }], outcome: 'COMMITTED' })
    } else if (url.pathname.endsWith('/operations') && req.method === 'GET' && !url.search.includes(id)) {
      const key = req.headers['x-annper-request-key']
      send(!url.search || (key === id && url.search === '?dataset=orders')
        ? [{ operation: id, dataset: 'orders', acceptedAt: '2026-12-27T06:31:14Z', outcome: 'COMMITTED' }] : [])
    } else if (url.pathname.endsWith('/layout')) {
      send({ screens: [], codes: {}, lookups: {} })
    } else if (url.pathname.endsWith('/studio') && req.method === 'GET') {
      send({ subject: 'test', roles: ['SECURITY'], revision: '1', published: null, template: null,
        grants: [], draft: null, versions: [], history: [] })
    } else {
      res.statusCode = 403
      send({ status: 403, correlationId: id, detail: 'Access denied', issues: [] })
    }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Missing loopback port')
    Object.defineProperty(globalThis, 'location', { configurable: true, value: {
      origin: 'http://127.0.0.1:' + address.port, replace: (url: string) => { redirect = url },
    } })
    await expect(rows('orders', 'v')).rejects.toThrow('Invalid page cursor')
    cursor = ''
    expect(await rows('orders', 'v', { status: 'Draft' })).toEqual([{ amount: '12345678912345678.00' }, { amount: '0.00' }])
    expect((await saveRows('orders', { key: id })).outcome).toBe('COMMITTED')
    expect((await recentOperations())[0]?.operation).toBe(id)
    expect((await checkSave('orders', { key: id })).outcome).toBe('COMMITTED')
    await expect(checkSave('customers', { key: id })).rejects.toThrow('Unconfirmed save')
    expect((await studio()).roles).toEqual(['SECURITY'])
    await expect(studio({ action: 'terminate' })).rejects.toThrow('Access denied')
    expect((await getLayout('v')).screens).toEqual([])
    await signOut(true)
    expect(redirect).toBe(endpoint)
    endpoint = 'http://unsafe.example.test/end'
    await expect(signOut(true)).rejects.toThrow('Invalid sign-out URL')
    endpoint = ''
    await signOut(true)
    expect(redirect).toBe('/workspace/')
  } finally {
    Reflect.deleteProperty(globalThis, 'location')
    server.close()
  }
})
