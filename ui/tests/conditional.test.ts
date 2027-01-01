// @vitest-environment node
import { createServer } from 'node:http'
import { expect, test } from 'vitest'
import { getSession } from '../client'
import { getLayout, lookupRows, rows, saveRows } from '../client/hub'
import { signOut } from '../client/signOut'

test('only the server can authorize a conditional read, including after saves, session changes and logout', async () => {
  const id = crypto.randomUUID()
  const tag = '"' + id + '"'
  const version = 'a'.repeat(64)
  let subject = 'editor'
  let mode = 'normal'
  let condition: string | undefined
  let refresh: string | null = null
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://localhost')
    condition = req.headers['if-none-match']
    refresh = url.searchParams.get('refresh')
    res.setHeader('X-Correlation-ID', id)
    res.setHeader('Content-Type', 'application/json')
    const send = (body: unknown) => res.end(JSON.stringify(body))
    if (url.pathname.endsWith('/logout')) return res.writeHead(204).end()
    if (url.pathname.endsWith('/session')) return send({ subject, locale: 'en-GB',
      applications: [{ id: 'ops', revision: '1', definitionVersion: version, screens: [] }] })
    if (mode === 'denied' || mode === 'stale') {
      res.statusCode = mode === 'denied' ? 403 : 409
      return send({ status: res.statusCode, correlationId: id, detail: 'Unavailable', issues: [] })
    }
    if (url.pathname.endsWith('/changes')) return send({ operation: id, outcome: 'UNKNOWN', rows: [] })
    res.setHeader('ETag', mode === 'wrong' ? '"unrelated"' : tag)
    if (condition || mode === 'unexpected') return res.writeHead(304).end()
    if (url.pathname.endsWith('/layout')) return send({ screens: [], codes: {}, lookups: {} })
    return send({ rows: [{ id: 'C41', name: 'Customer', active: true }], next: null })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')
  Object.assign(globalThis, { location: { origin: 'http://127.0.0.1:' + address.port } })
  const read = () => rows('customers', version)
  try {
    await getSession()
    const initial = await read()
    expect(condition).toBeUndefined()
    initial[0]!.name = 'Draft'
    expect((await read())[0]!.name).toBe('Customer')
    expect(condition).toBe(tag)
    await lookupRows('customers', version)
    expect(condition).toBeUndefined()
    await lookupRows('customers', version, true)
    expect(refresh).toBe('true')
    expect(condition).toBeUndefined()
    await getLayout(version)
    expect(condition).toBeUndefined()
    await getLayout(version)
    expect(condition).toBe(tag)
    await getLayout(version, true)
    expect(refresh).toBe('true')
    expect(condition).toBeUndefined()
    await getSession()
    await read()
    expect(condition).toBe(tag)
    mode = 'wrong'
    await expect(read()).rejects.toThrow('Unconfirmed conditional response')
    mode = 'unexpected'
    await expect(rows('customers', version, { search: 'other' })).rejects.toThrow('Unconfirmed conditional response')
    mode = 'normal'
    await saveRows('customers', { key: id })
    await read()
    expect(condition).toBeUndefined()
    subject = 'reader'
    await getSession()
    await read()
    expect(condition).toBeUndefined()
    for (const reason of ['stale', 'denied']) {
      mode = reason
      await expect(read()).rejects.toThrow('Unavailable')
      mode = 'normal'
      await getSession()
      await read()
      expect(condition).toBeUndefined()
    }
    for (let i = 0; i < 32; i++) await rows('customers', version, { search: String(i) })
    await read()
    expect(condition).toBeUndefined()
    await signOut()
    await read()
    expect(condition).toBeUndefined()
    await read()
    expect(condition).toBeUndefined()
  } finally {
    Reflect.deleteProperty(globalThis, 'location')
    server.close()
  }
})
