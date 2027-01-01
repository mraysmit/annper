import { createServer } from 'node:http'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Shell } from '../components/Shell'
import { Workspace } from '../workspace/Workspace'
import { Records } from '../workspace/Records'
import { Studio } from '../studio/Studio'

declare const jsdom: { reconfigure(options: { url: string }): void }

// Allow for session, layout, preference and data requests before the first grid render.
configure({ asyncUtilTimeout: 4000 })

// jsdom has no native modal lifecycle. Chrome tests cover focus and Escape in real dialogs.
HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
HTMLDialogElement.prototype.close ??= function () { this.open = false }

const id = crypto.randomUUID()
const digest = 'a'.repeat(64)
const options = ['Filter','Search','GroupBy','Detach','Refresh','New','Save','Edit','Delete','Next','Previous']
const field = (id: string, label: string, type: string, list: string | null = null) => ({
  id, label, type, list, generated: id === 'id', required: true, maxLength: 0,
})
const layout = {
  screens: [
    { id: 'orders', type: 'grid', title: 'Orders', criteria: [],
      fields: [field('id','ID','key'),field('status','Status','code','order-status'),
        field('amount','Amount','decimal'), field('customer','Customer','lookup','customers'), field('orderDate','Date','date')] },
    { id: 'customers', type: 'field', title: 'Customers', criteria: [],
      fields: [field('name','Name','text'),field('active','Active','boolean'),field('phone','Phone','text')] },
  ], codes: { 'order-status': ['Draft','Confirmed'], regions: ['EU','UK'] }, lookups: { customers: 'name' },
}
const customers = [
  { id: 'C1', version: '1', name: 'Amber', active: true, phone: '01' },
  { id: 'C2', version: '2', name: 'Indigo', active: false, phone: '02' },
]
const orders = [
  { id: 'O1', version: '1', amount: '9134567891234567.05', customer: 'C1', status: 'Draft', orderDate: '2026-12-28' },
  { id: 'O2', version: '2', amount: '0.00', customer: 'C2', status: 'Confirmed', orderDate: '2026-11-04' },
]
const definition = JSON.stringify({ layout, connection: 'ops-db', datasets: { orders: { view: 'orders-view' } },
  policy: { users: [], roles: [{ id: 'reader', active: true, grants: [{ screen: { id: 'orders' }, options: ['Refresh'] }] }],
    screens: layout.screens.map(s => ({ id: s.id, options: { Refresh: true, Delete: true } })) } })
const studioState = () => ({
  subject: 'maker', revision: '2', canPreview: false, roles: ['CONFIGURATOR','ADMIN','SECURITY','SUPPORT','DATABASE'],
  impact: { addedUsers: 0, removedUsers: 0, changedUsers: 0 },
  draft: { generation: '3', digest, content: definition, contributors: ['maker'], areas: ['LAYOUT'],
    reviews: [{ area: 'LAYOUT', reviewer: 'reviewer', reason: 'Verified' }] },
  template: definition, published: definition, grants: [{ subject: 'someone', role: 'SECURITY', proposer: 'other',
    approver: null, grantId: id, proposalReason: 'Cover team leave' }],
  versions: [{ number: 1, state: 'PUBLISHED', digest }], history: [], scheduledAt: null as string | null,
})
type Received = { action?: string; changes?: { action: string; fields: Record<string,unknown> }[]; key?: string }
let state = studioState()
let writes: Received[] = []
let outcome = 'COMMITTED'
let status = 'COMMITTED'
let denied = false
let invalidLayout = false
let preference = { revision: '0', stale: false, filters: null as Record<string,string> | null }
let message = ''
let rejectAck = false
let failPreferences = false
let supportReply: 'match' | 'none' | 'unsafe' | 'deny' = 'match'
let previewReply: 'ok' | 'inactive' | 'stale' | 'denied' | 'unsafe' = 'ok'
let saveReference: string | undefined
let checks = 0
let publication = digest
let register = layout.screens[0]!
let latestOrder = { ...orders[0]!, version: '2', amount: '9.10' }
let latestCustomer = customers[0]!
let missingOrder = false
let failedRead = 0
let denySave = 0
let holdOrderRead: ((send: () => void) => void) | undefined
let refreshed: string[] = []
let studioFailure = 0
let holdStudioRead: ((send: () => void) => void) | undefined
let stockOptions: string[] | undefined
let holdStockRead: ((send: () => void) => void) | undefined
const depot = { id: 'I71', version: '1', region: 'EU', product: 'P1', warehouse: 'North',
  reserved: '7', available: '39', onHand: '46', reorderAt: '12', status: 'Healthy' }
let stock = [depot]
const inventory = { id: 'inventory', title: 'Inventory by product', type: 'masterDetail', criteria: ['product'],
  fields: [field('warehouse','Warehouse','text'),field('onHand','On hand','integer'),
    field('reserved','Reserved','integer'),field('available','Available','integer'),
    field('reorderAt','Reorder at','integer'),field('status','Status','text')] }
const regions = { id:'regions', type:'treeDetail', title:'Regional hierarchy', criteria:[],
  fields:[field('name','Region','text'),field('owner','Owner','text')] }
const sales = { id:'sales',type:'chart',title:'Sales performance',criteria:['period'],
  fields:[field('month','Month','text'),field('actual','Actual','decimal'),field('target','Target','decimal')] }
const links = { id:'associations',type:'junction',title:'Customer products',criteria:['customer'],
  fields:[field('customer','Customer','lookup','customers'),field('product','Product','lookup','products'),field('linked','Assigned','boolean')] }
let grants: string[] | undefined
let holdDetail: ((send: () => void) => void) | undefined
let staleDetail = false
let badProjection = ''
let salesOnly = false
let reads: string[] = []
const views = () => grants ? [...layout.screens,regions,sales,links] : stockOptions ? [...layout.screens, inventory] : layout.screens
let server: ReturnType<typeof createServer>
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(async () => {
  salesOnly = false
  reads = []
  state = studioState()
  writes = []
  outcome = status = 'COMMITTED'
  denied = invalidLayout = false
  preference = { revision: '0', stale: false, filters: null }
  message = ''
  rejectAck = false
  failPreferences = false
  supportReply = 'match'
  previewReply = 'ok'
  saveReference = undefined
  checks = 0
  publication = digest
  register = layout.screens[0]!
  latestOrder = { ...orders[0]!, version: '2', amount: '9.10' }
  latestCustomer = customers[0]!
  missingOrder = false
  failedRead = denySave = 0
  holdOrderRead = undefined
  refreshed = []
  studioFailure = 0
  holdStudioRead = undefined
  stockOptions = holdStockRead = undefined
  stock = [depot]
  grants = holdDetail = undefined
  staleDetail = false
  badProjection = ''
  server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://localhost')
    const path = url.pathname.split('/').slice(3).join('/')
    if (url.searchParams.get('refresh') === 'true') refreshed.push(path)
    if (path.endsWith('/rows')) reads.push(path + (url.searchParams.get('lookup') === 'true' ? ' labels' : ''))
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('X-Correlation-ID', id)
    const send = (data: unknown) => res.end(JSON.stringify(data))
    if (failPreferences && (path === 'messages' || path.startsWith('preferences/'))) {
      res.writeHead(503, { 'Content-Type': 'application/problem+json' })
      return send({ status: 503, correlationId: id, detail: 'Service unavailable', issues: [] })
    }
    if (path === 'messages') return send(message ? [{ id, text: message, type: 'dialogNotice', priority: 1 }] : [])
    if (path === 'messages/' + id + '/acknowledgement' && req.method === 'POST') {
      if (rejectAck) { res.destroy(); return }
      message = ''
      return send({ id })
    }
    if (path === 'preferences/filters/ops.daily.orders') {
      if (req.method === 'GET') return send(preference)
      if (url.searchParams.get('revision') !== preference.revision) {
        res.writeHead(409)
        return send({ status: 409, correlationId: id, detail: 'Conflict', issues: [] })
      }
      let body = ''
      for await (const chunk of req) body += chunk
      preference = { revision: String(Number(preference.revision) + 1), stale: false,
        filters: req.method === 'PUT' ? JSON.parse(body) : null }
      return send(preference)
    }
    if (req.method === 'POST') {
      let body = ''
      for await (const chunk of req) body += chunk
      writes.push(JSON.parse(body))
    }
    if (path === 'studio/preview') {
      if (previewReply === 'denied') {
        res.writeHead(403)
        return send({ status: 403, correlationId: id, detail: 'Preview refused', issues: [] })
      }
      const candidate = writes.at(-1) as { screen: string; digest: string }
      const fields = layout.screens.find(item => item.id === candidate.screen)!.fields
      if (previewReply === 'stale') candidate.digest = '0'.repeat(64)
      if (previewReply === 'inactive') return send({ candidate, active: false, fields: [], options: [], rows: [] })
      const sample = candidate.screen === 'orders' ? orders[0] : { name: 'Sample customer', active: true, phone: '00' }
      return send({ candidate, active: true, fields, options: ['Refresh'],
        rows: [{ ...sample, ...(previewReply === 'unsafe' ? { privateValue: 'unexpected' } : {}) }] })
    }
    if (path === 'studio/diagnostics') {
      if (supportReply === 'deny') {
        res.writeHead(403)
        return send({ status: 403, correlationId: id, detail: 'Support access denied', issues: [] })
      }
      return send({ provider: 'ops-db', more: false, saves: supportReply === 'none' ? [] : [{
        operation: id, subjectRef: 'a'.repeat(24), dataset: 'orders', version: 1,
        durationMs: '94', checks: 8, delivered: false, delivery: 'ATTENTION', acceptedAt: '2026-12-28T01:00:00Z', outcome: 'UNKNOWN',
        ...(supportReply === 'unsafe' ? { subject: 'private-name' } : {}),
      }] })
    }
    if (path === 'studio' && req.method === 'GET' && holdStudioRead) {
      const snapshot = structuredClone(state)
      holdStudioRead(() => { send(snapshot) })
    } else if (path === 'studio' && req.method === 'POST' && studioFailure) {
      res.writeHead(studioFailure, { 'Content-Type': 'application/problem+json' })
      send({ status: studioFailure, correlationId: id, detail: 'Command refused', issues: [] })
    } else if ((path === 'session' || path === 'studio') && denied) {
      res.writeHead(403, { 'Content-Type': 'application/problem+json' })
      send({ status: 403, type: 'denied', code: 'denied', title: 'Denied', detail: 'Access revoked', correlationId: id,
        outcome: 'rejected', retryable: false, issues: [] })
    } else if (path === 'session') send({ subject: 'user', locale: 'en-GB', applications: [
      { id: 'ops', revision: '1', definitionVersion: publication, screens: (salesOnly ? [sales] : views()).map(s => ({
        id: s.id, options: s.id === 'inventory' ? stockOptions : s.id === 'associations' ? grants : options })) }] })
    else if (path === 'studio') send(state)
    else if (path === 'hub/layout') send(invalidLayout ? {} : { ...layout, screens: views().map(s => s.id === 'orders' ? register : s) })
    else if ((stockOptions || grants) && path === 'hub/products/rows') send({ rows: [
      { id: 'P1', name: 'Chair' }, { id: 'P2', name: 'Table' }], next: null })
    else if (badProjection === path) send({ rows:[{ id:'unexpected' }],next:null })
    else if (path === 'hub/risks/rows') send({ rows: [
      { id:'K2',version:'1',title:'Supply delay',rating:'High' }, { id:'K1',version:'1',title:'Asset loss',rating:'Low' }], next:null })
    else if (path === 'hub/regions/rows') {
      const key = url.searchParams.get('id')
      const base = { version: staleDetail && key ? '2' : '1', region:'EU', type:'Region', status:'Active' }
      const data = [
        { ...base,id:'R1',name:'Europe',parent:'—',parentId:'',childCount:'2',owner:'Dev' },
        { ...base,id:'R2',name:'West',parent:'Europe',parentId:'R1',childCount:'0',owner:'Blair' },
        { ...base,id:'R3',name:'East',parent:'Europe',parentId:'R1',childCount:'0',owner:'Alex' },
      ]
      const reply = () => { send({ rows:key ? data.filter(row => row.id === key) : data,next:null }) }
      if (key === 'R2' && holdDetail) holdDetail(reply)
      else reply()
    }
    else if (path === 'hub/sales/rows') send({ rows:[4,2,3,1].map(i => ({
      id:'S'+i,version:'1',region:'EU',month:'2026-0'+i,actual:i+'000.05',target:i+'000.75' })),next:null })
    else if (path === 'hub/associations/rows') send({ rows:[1,2].map(i => ({
      id:'A1.'+i,version:'1',region:'EU',customer:'C1',product:'P'+i,linked:i===1 })),next:null })
    else if (path === 'hub/inventory/rows') {
      const rows = url.searchParams.get('product') === 'P1' ? stock : []
      if (rows.length && holdStockRead) holdStockRead(() => { send({ rows, next: null }) })
      else send({ rows, next: null })
    }
    else if (path === 'hub/customers/rows') send({ rows: url.searchParams.has('lookup')
      ? customers.map(({ id, name, active }) => ({ id, name, active })) : url.searchParams.has('id') ? [latestCustomer] : customers, next: null })
    else if (path === 'hub/orders/rows') {
      if (failedRead) {
        res.writeHead(failedRead, { 'Content-Type': 'application/problem+json' })
        return send({ status: failedRead, correlationId: id, detail: 'Records unavailable', issues: [] })
      }
      const filter = url.searchParams.get('status')
      const records = url.searchParams.has('id') ? missingOrder ? [] : [latestOrder]
        : orders.filter(o => (!filter || filter === o.status) && !url.searchParams.has('search'))
      const reply = () => { send({ rows: records, next: null }) }
      if (holdOrderRead) holdOrderRead(reply)
      else reply()
    } else if (path.endsWith('/changes')) {
      saveReference = req.headers['x-correlation-id'] as string
      if (denySave) {
        res.writeHead(denySave, { 'Content-Type': 'application/problem+json' })
        return send({ status: denySave, correlationId: id, detail: 'Change refused', issues: [] })
      }
      if (outcome === 'DROP') { res.destroy(); return }
      send({ outcome, operation: id, rows: [{ id: path === 'hub/risks/changes' ? 'K1' : 'O1', version: '2' }] })
    } else if (path === 'hub/operations') {
      if (req.headers['x-annper-request-key']) checks++
      send(status === 'EMPTY' ? [] : [{ operation: id, dataset: grants ? 'associations' : stockOptions ? 'inventory' : 'orders', acceptedAt: '2026-12-28T01:00:00Z',
        outcome: status, delivery: 'PENDING' }])
    } else send({ rows: [], next: null })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing HTTP port')
  jsdom.reconfigure({ url: 'http://127.0.0.1:' + address.port + '/workspace/' })
})

afterEach(() => { cleanup(); server.closeAllConnections(); server.close() })

async function workspace() {
  render(<Workspace />)
  await screen.findByText('O1')
}

test('a Sales-only session ignores unrelated screens and requests no selectors', async () => {
  grants = ['Refresh']
  salesOnly = true
  render(<Workspace />)
  await screen.findByText('£1,000.05')
  expect(reads).toEqual(['hub/sales/rows'])
  expect(screen.queryByText('Customers')).toBeNull()
})

test('orders load only labels until customer records are opened', async () => {
  await workspace()
  expect(reads.sort()).toEqual(['hub/customers/rows labels', 'hub/orders/rows', 'hub/products/rows labels'])
  click('Customers')
  await waitFor(() => expect(reads).toContain('hub/customers/rows'))
  expect(reads).toContain('hub/employees/rows labels')
})

test('an invalid lookup is rejected before reading the register and can be retried', async () => {
  badProjection = 'hub/customers/rows'
  render(<Workspace />)
  await screen.findByText('Unable to load choices.')
  expect(reads).not.toContain('hub/orders/rows')
  badProjection = ''
  click('Retry')
  await screen.findByText('O1')
})

test('late region details cannot replace a newer selection and refresh restores expansion', async () => {
  grants = ['Refresh']
  await workspace()
  click(regions.title)
  await screen.findByText('Dev')
  const root = screen.getByRole('button',{ name:'Europe' })
  fireEvent.keyDown(root,{ key:'ArrowRight' })
  expect(document.activeElement?.textContent).toBe('West')
  fireEvent.keyDown(document.activeElement!,{ key:'ArrowDown' })
  expect(document.activeElement?.textContent).toBe('East')
  fireEvent.keyDown(document.activeElement!,{ key:'ArrowUp' })
  expect(document.activeElement?.textContent).toBe('West')
  fireEvent.keyDown(document.activeElement!,{ key:'End' })
  expect(document.activeElement?.textContent).toBe('East')
  fireEvent.keyDown(document.activeElement!,{ key:'ArrowLeft' })
  expect(document.activeElement).toBe(root)
  fireEvent.keyDown(root,{ key:'ArrowLeft' })
  expect(screen.queryByRole('button',{ name:'West' })).toBeNull()
  fireEvent.keyDown(root,{ key:'ArrowRight' })
  fireEvent.keyDown(root,{ key:'Home' })
  expect(document.activeElement).toBe(root)
  let release: (() => void) | undefined
  holdDetail = send => { release = send }
  click('West')
  await waitFor(() => expect(release).toBeDefined())
  click('East')
  await screen.findByText('Alex')
  release!()
  await new Promise(resolve => setTimeout(resolve, 30))
  expect(screen.queryByText('Blair')).toBeNull()
  expect(screen.getByText('Alex')).toBeDefined()
  click('Collapse Europe')
  await screen.findByText('Dev')
  click('Refresh')
  await screen.findByText('Dev')
  expect(screen.queryByRole('button',{name:'West'})).toBeNull()
  click('Expand Europe')
  staleDetail = true
  click('East')
  await screen.findByText(/This region changed/)
  expect(screen.queryByText('Alex')).toBeNull()
  staleDetail = false
  refreshed = []
  click('Refresh')
  await screen.findByText('Alex')
  expect(refreshed.filter(path => path === 'hub/regions/rows')).toHaveLength(2)
})

test.each([
  [regions.title,'regions','Unable to load the regional hierarchy.','Dev'],
  [sales.title,'sales','Unable to load sales.','£1,000.05'],
  [links.title,'associations','Unable to load customer products.','Chair'],
])('%s rejects an invalid response and can refresh', async (title,dataset,error,expected) => {
  grants = ['Refresh']
  badProjection = 'hub/' + dataset + '/rows'
  await workspace()
  click(title)
  await screen.findByText(error)
  badProjection = ''
  click('Refresh')
  await screen.findByText(expected)
  if (dataset !== 'associations') expect(refreshed).toContain('hub/' + dataset + '/rows')
  expect(screen.queryByText(error)).toBeNull()
})

test('sales periods select the latest months in order with exact penny amounts', async () => {
  grants = ['Refresh']
  await workspace()
  click(sales.title)
  const table = within(await screen.findByRole('table',{ name:'Actual against target' }))
  expect(table.getAllByRole('rowheader').map(row => row.textContent)).toEqual(['2026-01','2026-02','2026-03','2026-04'])
  change('Period','3')
  expect(table.getAllByRole('rowheader').map(row => row.textContent)).toEqual(['2026-02','2026-03','2026-04'])
  expect(table.getByText('£4,000.05')).toBeDefined()
  expect(table.getByText('£4,000.75')).toBeDefined()
  click('Refresh')
  await screen.findByText('£2,000.05')
  expect(screen.queryByText('£1,000.05')).toBeNull()
})

test.each(['Add','Remove'])('the customer product grid grants only %s', async option => {
  grants = ['Save',option]
  await workspace()
  click(links.title)
  const chair = await screen.findByLabelText('Assigned · Chair') as HTMLInputElement
  const table = screen.getByLabelText('Assigned · Table') as HTMLInputElement
  expect(chair.disabled).toBe(option === 'Add')
  expect(table.disabled).toBe(option === 'Remove')
  fireEvent.click(option === 'Add' ? table : chair)
  click('Save')
  await screen.findByText(/Customer products saved/)
  expect(writes[0]?.changes).toEqual([{ action:'UPDATE',id:option === 'Add' ? 'A1.2' : 'A1.1',
    version:'1',fields:{ linked:option === 'Add' } }])
})

test('customer product conflict blocks resubmission until the current links are reloaded', async () => {
  grants = ['Add','Remove','Save','Refresh']
  await workspace()
  click(links.title)
  fireEvent.click(await screen.findByLabelText('Assigned · Chair'))
  fireEvent.click(screen.getByLabelText('Assigned · Table'))
  click('Refresh')
  click('Cancel')
  outcome = 'CONFLICT'
  click('Save')
  await screen.findByText(/Customer products changed/)
  expect((screen.getByRole('button',{ name:'Save' }) as HTMLButtonElement).disabled).toBe(true)
  expect(writes[0]?.changes).toHaveLength(2)
  click('Discard changes')
  click('Discard')
  expect((await screen.findByLabelText('Assigned · Chair') as HTMLInputElement).checked).toBe(true)
  expect(writes).toHaveLength(1)
})

test('an unconfirmed link batch uses status checks and cannot be submitted twice', async () => {
  grants = ['Add','Save']
  await workspace()
  click(links.title)
  fireEvent.click(await screen.findByLabelText('Assigned · Table'))
  outcome = 'DROP'
  click('Save')
  await screen.findByText(/Save unconfirmed/)
  click('Check status')
  await screen.findByText(/Customer products saved/)
  expect(writes).toHaveLength(1)
})

test.each(['reader','manager'])('the separate Risk %s uses the shared grid with their own commands', async role => {
  const fields = [
    { id:'id',label:'Risk',type:'key',generated:true },{ id:'title',label:'Risk title',type:'text',generated:false },
    { id:'rating',label:'Rating',type:'text',generated:false },
  ].map(item => ({ ...item,required:true,maxLength:120,list:null })) as import('../client/hub').Screen['fields']
  const risk = { id:'risks',title:'Risk register',type:'grid',criteria:[],fields }
  render(<Records screen={risk} layout={{ screens:[risk], codes:{}, lookups:{} }} version={digest}
    locale="en-GB" options={role === 'reader' ? ['Refresh'] : ['Refresh','Edit','Save']}
    lookups={{}} changed={() => {}} active refreshId={0} />)
  await screen.findByText('Supply delay')
  expect(screen.getByText('2 records')).toBeDefined()
  click('Sort by Risk title')
  expect(screen.getAllByRole('rowheader').map(row => row.textContent)).toEqual(['K1','K2'])
  expect(screen.queryByText('Customer')).toBeNull()
  if (role === 'reader') expect(screen.queryByRole('button',{ name:'Edit' })).toBeNull()
  else {
    click('K1')
    click('Edit')
    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('Risk title'),{ target:{ value:'Asset damage' } })
    click('Save')
    await screen.findByText('Saved K1')
    expect(writes[0]?.changes).toEqual([
      { action:'UPDATE',id:'K1',version:'1',fields:{ title:'Asset damage' } },
    ])
    expect(screen.queryByRole('button',{ name:'Delete' })).toBeNull()
  }
})

async function openStock(grants = options) {
  stockOptions = grants
  await workspace()
  click(inventory.title)
  await screen.findByText('North')
}
const available = 'Available · North'

test('inventory keeps exact counts and guards navigation until a draft is discarded', async () => {
  await openStock()
  change(available, '9223372036854775801')
  expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
  change(available, '9007199254740993')
  expect(screen.getByText('9,007,199,254,741,000')).toBeDefined()
  change(available, '12')
  expect(screen.getByText('Reorder')).toBeDefined()
  click('Refresh')
  click('Cancel')
  expect((screen.getByLabelText(available) as HTMLInputElement).value).toBe('12')
  click('Next')
  click('Discard')
  await screen.findByText('No stock locations for this product.')
  click('Previous')
  expect((await screen.findByLabelText(available) as HTMLInputElement).value).toBe('39')
  expect(writes).toHaveLength(0)
})

test('a lost inventory reply locks the product and checks the original save without resending', async () => {
  await openStock()
  outcome = 'DROP'
  change(available, '20')
  click('Save')
  await screen.findByText(/Save unconfirmed/)
  expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true)
  expect(writes[0]).toMatchObject({ product: 'P1', definitionVersion: digest, changes: [
    { action: 'UPDATE', id: 'I71', version: '1', fields: { available: '20' } }] })
  status = 'IN_PROGRESS'
  click('Check status')
  await waitFor(() => expect(checks).toBe(1))
  status = 'COMMITTED'
  click('Check status')
  await screen.findByText(/Stock saved/)
  expect(checks).toBe(2)
  expect(writes).toHaveLength(1)
})

test('a stock conflict requires review and an explicit save against the current version', async () => {
  await openStock()
  change(available, '25')
  outcome = 'CONFLICT'
  stock = [{ ...depot, version: '2', available: '30', onHand: '37' }]
  click('Save')
  await screen.findByText('North · Original 39 · Current 30 · Proposed 25')
  click('Keep proposed changes')
  expect(writes).toHaveLength(1)
  outcome = 'COMMITTED'
  click('Save')
  await screen.findByText(/Stock saved/)
  expect(writes[1]).toMatchObject({ changes: [{ id: 'I71', version: '2', fields: { available: '25' } }] })
  expect(writes[1]?.key).not.toBe(writes[0]?.key)
})

test('a missing stock location prevents rebasing and a failed review can be retried', async () => {
  await openStock()
  change(available, '15')
  outcome = 'CONFLICT'
  stock = [depot, depot]
  click('Save')
  await screen.findByText(/Unable to load current stock/)
  stock = []
  click('Review again')
  await waitFor(() => expect(screen.queryByText(/Unable to load current stock/)).toBeNull())
  expect(screen.getByText(/Current Unavailable · Proposed 15/)).toBeDefined()
  expect((screen.getByRole('button', { name: 'Keep proposed changes' }) as HTMLButtonElement).disabled).toBe(true)
  click('Use current stock')
  await screen.findByText('No stock locations for this product.')
  expect(writes).toHaveLength(1)
})

test('a rejected stock save retains the draft and the original correlation ID', async () => {
  await openStock()
  change(available, '13')
  outcome = 'REJECTED'
  click('Save')
  const error = await screen.findByText(/No stock changes were saved/)
  expect(error.textContent).toContain(saveReference)
  expect((screen.getByLabelText(available) as HTMLInputElement).value).toBe('13')
  click('Discard changes')
  click('Discard')
  expect((await screen.findByLabelText(available) as HTMLInputElement).value).toBe('39')
})

test('read-only inventory rejects mismatched product data and ignores a late read', async () => {
  await openStock(['Refresh','Previous','Next'])
  expect(screen.queryByLabelText(available)).toBeNull()
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  stock = [{ ...depot, product: 'P2' }]
  click('Refresh')
  await screen.findByText('Unable to load stock.')
  stock = [depot]
  let release: (() => void) | undefined
  holdStockRead = send => { release = send }
  click('Refresh')
  await waitFor(() => expect(release).toBeDefined())
  click('Next')
  await screen.findByText('No stock locations for this product.')
  release!()
  holdStockRead = undefined
  click('Refresh')
  await screen.findByText('No stock locations for this product.')
  expect(screen.queryByText('North')).toBeNull()
})

test('reattaching a standalone screen retains the saved criteria and current selection', async () => {
  preference = { revision: '1', filters: { status: 'Confirmed' }, stale: false }
  history.replaceState(null, '', '?screen=orders&detached=1')
  render(<Workspace />)
  await screen.findByText('O2')
  expect(screen.queryByText('O1')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Customers' })).toBeNull()
  click('Reattach')
  expect(location.search).toBe('?screen=orders')
  expect(screen.getByRole('button', { name: 'Customers' })).toBeDefined()
  expect(screen.getByRole('button', { name: 'O2' }).getAttribute('aria-pressed')).toBe('true')
})

test('a stale filter reset can be retried without losing the current criteria', async () => {
  preference = { revision: '1', filters: { status: 'Confirmed' }, stale: false }
  render(<Workspace />)
  await screen.findByText('O2')
  click('Filter (1 active)')
  preference.revision = '2'
  click('Reset saved filters')
  await screen.findByText(/Saved filters changed/)
  click('Check saved filters')
  await screen.findByText(/Saved revision refreshed/)
  click('Reset saved filters')
  await screen.findByText(/Saved filters reset/)
  expect(preference.filters).toBeNull()
  expect(screen.queryByText('O1')).toBeNull()
  click('Save applied filters')
  await screen.findByText('Filters saved.')
  expect(preference.filters).toEqual({ status: 'Confirmed' })
})

test('retrying failed preference and message reads keeps working filters intact', async () => {
  failPreferences = true
  await workspace()
  await screen.findByText('Unable to check messages.')
  click('Filter')
  change('Status', 'Confirmed')
  click('Apply')
  await screen.findByText('1 order')
  failPreferences = false
  click('Check saved filters')
  await screen.findByText(/Saved revision refreshed/)
  click('Messages')
  click('Retry')
  await screen.findByText('No messages.')
  expect(screen.queryByText('O1')).toBeNull()
})

test('an obsolete preference can be replaced without applying stale filters', async () => {
  preference = { revision: '8', filters: null, stale: true }
  await workspace()
  expect(screen.getByText(/earlier definition/)).toBeDefined()
  click('Filter')
  click('Reset saved filters')
  await screen.findByText(/Saved filters reset/)
  expect(preference.revision).toBe('9')
})

test('closing a notice does not acknowledge it and a failed acknowledgement can be retried', async () => {
  message = '<strong>Confirm receipt</strong>'
  await workspace()
  await screen.findByText(message)
  fireEvent.click(screen.getByText('Close'))
  click('Messages (1)')
  rejectAck = true
  click('Acknowledge')
  await screen.findByText(/Unable to acknowledge/)
  rejectAck = false
  click('Acknowledge')
  await screen.findByText('No messages.')
  expect(message).toBe('')
})

test('grid keeps exact amounts and lookup labels, filters and navigates customers', async () => {
  await workspace()
  expect(screen.getByText('£9,134,567,891,234,567.05')).toBeDefined()
  click('O2')
  click('Group by status')
  expect(screen.getByRole('button',{ name:'O2' }).getAttribute('aria-pressed')).toBe('true')
  click('Filter')
  change('Status','Confirmed')
  click('Apply')
  await screen.findByText('1 order')
  expect(screen.queryByText('O1')).toBeNull()
  click('Clear')
  await screen.findByText('O1')
  click('Customers')
  await screen.findByDisplayValue('Amber')
  click('Next')
  expect(screen.getByDisplayValue('Indigo')).toBeDefined()
  click('Previous')
  click('Edit')
  const dialog = within(screen.getByRole('dialog'))
  fireEvent.click(dialog.getByLabelText('Active'))
  click('Save')
  await screen.findByText('Saved O1')
  expect(writes[0]?.changes?.[0]?.fields).toEqual({ active: false })
})

test('keyboard sorting, skip to rows and screen navigation retain the current order', async () => {
  await workspace()
  click('Sort by Amount')
  expect(screen.getAllByRole('rowheader')[0]!.textContent).toBe('O2')
  click('Skip to rows')
  expect(document.activeElement?.textContent).toBe('O2')
  expect(screen.getByText('O1').closest('button')?.getAttribute('aria-pressed')).toBe('true')
  click('Sort by Amount')
  expect(screen.getAllByRole('rowheader')[0]!.textContent).toBe('O1')
  click('O2')
  const ordersTab = screen.getByRole('button', {name:'Orders'})
  const customersTab = screen.getByRole('button', {name:'Customers'})
  for (const key of ['ArrowLeft','ArrowRight','End']) {
    fireEvent.keyDown(ordersTab, {key})
    expect(document.activeElement).toBe(customersTab)
  }
  fireEvent.keyDown(customersTab, {key:'Home'})
  expect(document.activeElement).toBe(ordersTab)
  click('Customers')
  await screen.findByDisplayValue('Amber')
  expect(location.search).toBe('?screen=customers')
  click('Orders')
  await screen.findByRole('rowheader',{name:'O2'})
  expect(screen.getByText('O2').closest('button')?.getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('button',{name:'Sort by Amount'}).closest('th')?.getAttribute('aria-sort')).toBe('descending')
})

test('removing collapsed criteria restores rows and returns focus to the heading', async () => {
  await workspace()
  click('Filter')
  change('Search','absent')
  change('Status','Confirmed')
  click('Apply')
  await screen.findByText('No records found.')
  click('Filter (2 active)')
  click('Remove filter: Search absent')
  expect(document.activeElement?.textContent).toBe('Orders')
  await screen.findByText('1 order')
  expect(screen.getByText('O2')).toBeDefined()
  click('Clear filters')
  await screen.findByText('2 orders')
  expect(document.activeElement?.textContent).toBe('Orders')
})

test('lookup Enter, cancellation and discard leave the business store untouched', async () => {
  await workspace()
  click('New')
  fireEvent.keyDown(screen.getByLabelText('Customer'), { key: 'Enter' })
  const picker = screen.getByRole('dialog',{name:'Look up customer'})
  fireEvent.change(within(picker).getByRole('searchbox'),{target:{value:'Indigo'}})
  expect(within(picker).getByText('No matching records.')).toBeDefined()
  fireEvent.change(within(picker).getByRole('searchbox'),{target:{value:'c1'}})
  expect(within(picker).queryByText('Indigo')).toBeNull()
  fireEvent.click(within(picker).getByText('Amber'))
  expect((screen.getByLabelText('Customer') as HTMLSelectElement).value).toBe('C1')
  click('Choose customer')
  const search = within(screen.getByRole('dialog',{name:'Look up customer'})).getByRole('searchbox')
  fireEvent.change(search, {target:{value:'Harbour'}})
  fireEvent.keyDown(search, {key:'Escape'})
  expect(screen.queryByRole('dialog',{name:'Look up customer'})).toBeNull()
  click('Choose customer')
  fireEvent(screen.getByRole('dialog',{name:'Look up customer'}), new Event('cancel', {cancelable:true}))
  click('Cancel')
  fireEvent.click(within(screen.getByRole('dialog',{name:'Discard changes?'})).getByText('Cancel'))
  expect((screen.getByLabelText('Customer') as HTMLSelectElement).value).toBe('C1')
  click('Cancel')
  click('Discard')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(writes).toHaveLength(0)
})

test('insert omits inactive choices, validates required values and confirms delete separately', async () => {
  await workspace()
  click('New')
  expect(screen.queryByRole('option', { name: /Indigo/ })).toBeNull()
  change('Amount','12.10')
  change('Customer','C1')
  change('Date','2026-12-28')
  click('Save')
  await screen.findByText('Saved O1')
  expect(writes[0]?.changes?.[0]).toMatchObject({ action:'INSERT', fields:{ amount:'12.10', customer:'C1' } })
  await screen.findByText('O1')
  click('Delete')
  click('Cancel')
  expect(writes).toHaveLength(1)
  click('Delete')
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{ name:'Delete' }))
  await screen.findByText('Deleted O1')
  expect(writes[1]?.changes?.[0]).toMatchObject({ action:'DELETE', fields:{} })
})

test('interrupted response permits status checks without submitting a second write', async () => {
  await workspace()
  outcome = 'DROP'
  click('Edit')
  change('Amount','2.10')
  click('Save')
  await screen.findByText(/Unable to confirm/)
  expect(saveReference).toBeDefined()
  expect(saveReference).not.toBe(writes[0]?.key)
  expect(screen.getByRole('alert').textContent).toContain('Correlation ID ' + saveReference)
  status = 'IN_PROGRESS'
  click('Check status')
  await screen.findByText(/Outcome unknown/)
  status = 'COMMITTED'
  click('Check status')
  await screen.findByText(/Change confirmed/)
  expect(checks).toBe(2)
  expect(writes).toHaveLength(1)
  click('Recent operations')
  await screen.findByText('Committed')
  status = 'EMPTY'
  click('Check status')
  await screen.findByText('No recent operations.')
})

test('cancel during conflict review preserves the proposed values and does not submit', async () => {
  await workspace()
  click('Edit')
  change('Amount','10.01')
  outcome = 'CONFLICT'
  click('Save')
  await screen.findByText('This record has changed')
  click('Cancel')
  expect(screen.getByDisplayValue('10.01')).toBeDefined()
  expect(writes).toHaveLength(1)
})

test('conflict preserves other fields, requires an explicit save and handles rejection', async () => {
  await workspace()
  click('Edit')
  click('Save')
  await screen.findByText('Change a value before saving.')
  change('Status','Confirmed')
  outcome = 'CONFLICT'
  click('Save')
  await screen.findByText('This record has changed')
  click('Use mine')
  expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('9.10')
  expect(writes).toHaveLength(1)
  outcome = 'REJECTED'
  click('Save')
  await screen.findByText(/The change was not saved/)
  expect(writes[1]?.changes?.[0]?.fields).toEqual({ status:'Confirmed' })
  expect(writes[1]?.key).not.toBe(writes[0]?.key)
})

test('retry after invalid layout and discard protected values when access changes', async () => {
  invalidLayout = true
  render(<Workspace />)
  await screen.findByText('Unable to load Operations Hub.')
  invalidLayout = false
  fireEvent.click(screen.getByRole('button',{ name:/Retry/ }))
  await screen.findByText('Amber')
  denied = true
  fireEvent.focus(window)
  await screen.findByText('Access revoked')
  expect(screen.queryByText('Amber')).toBeNull()
  click('Recent operations')
  await screen.findByText('Committed')
})

function publishOrders() {
  publication = 'b'.repeat(64)
  register = { ...register, title: 'Daily orders' }
  fireEvent.focus(window)
}

test('a caption change preserves a dirty order and submits only under the newly checked definition', async () => {
  await workspace()
  click('Edit')
  change('Amount', '29.05')
  latestOrder = orders[0]!
  publishOrders()
  await screen.findByRole('heading', { name: 'Daily orders' })
  await screen.findByDisplayValue('29.05')
  expect(refreshed).toContain('hub/orders/rows')
  click('Save')
  await screen.findByText('Saved O1')
  expect(writes).toEqual([expect.objectContaining({ definitionVersion: publication, changes: [
    { action: 'UPDATE', id: 'O1', version: '1', fields: { amount: '29.05' } },
  ] })])
  await waitFor(() => expect(refreshed).toEqual(expect.arrayContaining([
    'hub/layout','hub/customers/rows','hub/products/rows','hub/orders/rows',
  ])))
})

test('a customer draft survives publication and a concurrent edit requires explicit conflict review', async () => {
  await workspace()
  click('Customers')
  await screen.findByDisplayValue('Amber')
  click('Edit')
  const dialog = within(screen.getByRole('dialog'))
  fireEvent.change(dialog.getByLabelText('Phone'), { target: { value: '0202' } })
  latestCustomer = { ...customers[0]!, version: '3', name: 'Harbour' }
  publishOrders()
  const title = await screen.findByText('This record has changed')
  expect(document.activeElement).toBe(title)
  fireEvent.keyDown(title, { key: 'Enter' })
  expect(writes).toHaveLength(0)
  click('Use mine')
  const current = within(screen.getByRole('dialog'))
  expect(current.getByDisplayValue('Harbour')).toBeDefined()
  expect(current.getByDisplayValue('0202')).toBeDefined()
  latestCustomer = { ...latestCustomer, version: '4', phone: '0303' }
  outcome = 'CONFLICT'
  click('Save')
  await screen.findByText('This record has changed')
  expect(writes[0]).toMatchObject({ definitionVersion: publication, changes: [
    { action: 'UPDATE', id: 'C1', version: '3', fields: { phone: '0202' } },
  ] })
  expect(screen.getByText('0303')).toBeDefined()
  click('Use latest')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(writes).toHaveLength(1)
})

test('a changed form constraint requires correction and revalidation before an explicit save', async () => {
  await workspace()
  click('Edit')
  change('Amount','123.45')
  latestOrder = orders[0]!
  register = { ...register, fields: register.fields.map(f => f.id === 'amount' ? { ...f, maxLength: 5 } : f) }
  publishOrders()
  await screen.findByText(/Revalidate your entries/)
  expect((screen.getByRole('button', { name:'Save' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.submit(screen.getByLabelText('Amount').closest('form')!)
  click('Revalidate')
  await screen.findByText(/Check Amount/)
  change('Amount','42.15')
  click('Revalidate')
  expect(writes).toHaveLength(0)
  click('Save')
  await screen.findByText('Saved O1')
  expect(writes[0]).toMatchObject({ definitionVersion: publication })
})

test('revoking a row during publication discards the protected order draft', async () => {
  await workspace()
  click('Edit')
  change('Amount','71.04')
  missingOrder = true
  publishOrders()
  await screen.findByText(/no longer available/)
  expect(screen.queryByDisplayValue('71.04')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(writes).toHaveLength(0)
})

test('a connection interruption hides a permitted draft and reconnecting does not submit it', async () => {
  await workspace()
  click('Edit')
  change('Amount', '75.25')
  fireEvent(window, new Event('offline'))
  await screen.findByText(/Connection interrupted/)
  expect(screen.queryByDisplayValue('75.25')).toBeNull()
  expect(screen.queryByRole('button', { name:'Save' })).toBeNull()
  fireEvent(window, new Event('online'))
  await screen.findByDisplayValue('75.25')
  expect(writes).toHaveLength(0)
})

test.each([401,403])('a %i during Save clears the form and the register immediately', async status => {
  await workspace()
  click('Edit')
  change('Amount','41.50')
  denySave = status
  click('Save')
  await screen.findByText(/Change refused/)
  expect(screen.queryByDisplayValue('41.50')).toBeNull()
  expect(screen.queryByText('O1')).toBeNull()
  expect(screen.getByText(status === 401 ? 'Sign in' : 'Sign out')).toBeDefined()
})

test('a failed conflict read can be retried without treating the rejected write as an unknown outcome', async () => {
  await workspace()
  click('Edit')
  change('Amount','6.20')
  outcome = 'CONFLICT'
  failedRead = 503
  click('Save')
  await screen.findByText(/Records unavailable/)
  expect(screen.queryByText('Check status')).toBeNull()
  failedRead = 0
  click('Retry')
  await screen.findByText('This record has changed')
  click('Use mine')
  expect(screen.getByDisplayValue('6.20')).toBeDefined()
  expect(writes).toHaveLength(1)
})

test('closing an unconfirmed save keeps its original identity and prevents another edit', async () => {
  await workspace()
  click('Edit')
  change('Amount','6.20')
  outcome = 'DROP'
  click('Save')
  await screen.findByText(/Unable to confirm/)
  click('Close draft')
  expect((screen.getByRole('button', { name:'Edit' }) as HTMLButtonElement).disabled).toBe(true)
  click('Review save')
  click('Check status')
  await screen.findByText(/Change confirmed/)
  expect(writes).toHaveLength(1)
  expect(checks).toBe(1)
})

test('returning users may work on unrelated records while their earlier save is unresolved', async () => {
  status = 'UNKNOWN'
  await workspace()
  expect((screen.getByRole('button', { name:'New' }) as HTMLButtonElement).disabled).toBe(true)
  click('Customers')
  await screen.findByDisplayValue('Amber')
  expect((screen.getByRole('button', { name:'New' }) as HTMLButtonElement).disabled).toBe(false)
  click('Orders')
  click('Recent operations')
  await screen.findByText('Unconfirmed')
  status = 'FAILED'
  click('Check status')
  await screen.findByText('Failed')
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable:true }))
  expect((screen.getByRole('button', { name:'New' }) as HTMLButtonElement).disabled).toBe(false)
  expect(writes).toHaveLength(0)
})

test('a delayed response cannot replace a newer filter result and a failed refresh can be retried', async () => {
  await workspace()
  let release: (() => void) | undefined
  holdOrderRead = send => { release = send }
  click('Refresh')
  await waitFor(() => expect(release).toBeDefined())
  holdOrderRead = undefined
  click('Filter')
  change('Status','Confirmed')
  click('Apply')
  await screen.findByText('1 order')
  release!()
  failedRead = 503
  click('Refresh')
  await screen.findByText(/Records unavailable/)
  expect(screen.queryByText('No records found.')).toBeNull()
  failedRead = 0
  click('Retry')
  await screen.findByText('1 order')
  expect(screen.queryByText('O1')).toBeNull()
})

test('support lookup clears old results and rejects invalid IDs, unsafe replies and revoked access', async () => {
  render(<Studio />)
  await screen.findByText('Audit')
  click('Audit')
  change('Correlation ID','bad')
  click('Search')
  await screen.findByText('Enter a valid correlation ID.')
  expect(writes).toHaveLength(0)
  change('Correlation ID',' ' + id + ' ')
  click('Search')
  await screen.findByText('UNKNOWN')
  expect(screen.getByText(/Ask Operations/)).toBeDefined()
  expect(writes).toEqual([{ correlationId: id }])
  expect(screen.getByText('a'.repeat(24))).toBeDefined()
  supportReply = 'none'
  click('Search')
  await screen.findByText('No matching saves.')
  expect(screen.queryByText('UNKNOWN')).toBeNull()
  supportReply = 'unsafe'
  click('Search')
  await screen.findByText(/Unable to check saves/)
  expect(screen.queryByText('private-name')).toBeNull()
  supportReply = 'deny'
  click('Search')
  await screen.findByText(/Support access denied/)
  state.roles = ['CONFIGURATOR']
  fireEvent.focus(window)
  await waitFor(() => expect(screen.queryByLabelText('Correlation ID')).toBeNull())
})

test('Studio keeps unsaved edits while navigating and the save shortcut still requires confirmation', async () => {
  render(<MemoryRouter><Shell name="Studio" skip="Skip" help="Studio help" description="Author applications">
    <Studio /></Shell></MemoryRouter>)
  await screen.findByLabelText('Orders title')
  change('Orders title', 'Edited')
  const leave = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(leave)
  expect(leave.defaultPrevented).toBe(true)
  click('Audit')
  expect(document.activeElement?.textContent).toBe('Find a save')
  fireEvent.keyDown(window,{ctrlKey:true,key:'s'})
  expect(screen.queryByRole('dialog')).toBeNull()
  click('Application')
  expect(document.activeElement?.textContent).toBe('Operations Hub')
  expect(screen.getByDisplayValue('Edited')).toBeDefined()
  fireEvent.keyDown(window,{metaKey:true,key:'s'})
  change('Reason','Check title')
  fireEvent.keyDown(window,{ctrlKey:true,key:'s'})
  expect(screen.getByDisplayValue('Check title')).toBeDefined()
  click('Cancel')
  expect(writes).toHaveLength(0)
})

test('Studio limits preview to the saved candidate and discards results on role, screen and local changes', async () => {
  state.canPreview = true
  render(<Studio />)
  await screen.findByLabelText('Orders title')
  click('Preview')
  click('Preview screen')
  await screen.findByText('Orders · 1 sample record')
  expect(writes).toEqual([{ revision:'2', generation:'3', digest, role:'reader', screen:'orders' }])
  expect(screen.getByText('£9,134,567,891,234,567.05')).toBeDefined()
  change('Preview role','editor')
  expect(screen.queryByText(/sample record/)).toBeNull()
  previewReply = 'inactive'
  click('Preview screen')
  await screen.findByText('This role is inactive.')
  click('Customers')
  expect(screen.queryByText('This role is inactive.')).toBeNull()
  previewReply = 'ok'
  click('Preview screen')
  await screen.findByText('Sample customer')
  change('Customers title','Local')
  expect(screen.queryByText('Sample customer')).toBeNull()
  expect(screen.queryByText('Preview screen')).toBeNull()
  expect(screen.getByText(/Save the draft before previewing/)).toBeDefined()
  expect(writes).toHaveLength(3)
})

test.each(['denied','stale','unsafe'] as const)('Studio withholds %s previews', async mode => {
  state.canPreview = true
  previewReply = mode
  render(<Studio />)
  await screen.findByLabelText('Orders title')
  click('Preview screen')
  await screen.findByText(mode === 'denied' ? /Preview refused/ : /Unable to preview/)
  expect(screen.queryByText(/sample record/)).toBeNull()
})

test('Studio returns focus to the selected screen and opens the requested property', async () => {
  render(<Studio />)
  await screen.findByLabelText('Orders title')
  click('List')
  expect(document.activeElement?.textContent).toBe('Orders')
  click('Customers')
  expect(document.activeElement).toBe(screen.getByLabelText('Customers title'))
  click('List')
  expect(document.activeElement?.textContent).toBe('Customers')
  click('Orders')
  click('Layout')
  expect(document.activeElement?.textContent).toBe('Orders')
  click('Amount')
  expect(document.activeElement).toBe(screen.getByLabelText('amount label'))
  change('amount label', '')
  click('Layout')
  click('amount')
  expect(document.activeElement).toBe(screen.getByLabelText('amount label'))
  change('Orders title', '')
  click('List')
  expect(document.activeElement?.textContent).toBe('orders')
  click('Edit')
  expect(document.activeElement).toBe(screen.getByLabelText('Orders title'))
  const option = screen.getByLabelText('Delete') as HTMLInputElement
  fireEvent.click(option)
  expect(option.checked).toBe(false)
  click('Undo')
  expect(option.checked).toBe(true)
  expect(writes).toHaveLength(0)
})

test('a read-only reviewer can inspect screens without focusing disabled properties', async () => {
  state.roles = ['REVIEW_LAYOUT']
  render(<Studio />)
  await screen.findByLabelText('Orders title')
  click('List')
  click('Customers')
  expect(document.activeElement?.textContent).toBe('Screen properties')
  expect((screen.getByLabelText('Customers title') as HTMLInputElement).disabled).toBe(true)
  click('Layout')
  click('Name')
  expect(document.activeElement?.textContent).toBe('Screen properties')
  expect((screen.getByLabelText('name label') as HTMLInputElement).disabled).toBe(true)
  expect(screen.queryByText('Undo')).toBeNull()
  expect(writes).toHaveLength(0)
})

test('draft history is local to the author and revision and branches after undo', async () => {
  render(<Studio />)
  await screen.findByLabelText('Orders title')
  change('Orders title', 'Revised')
  click('Undo')
  expect(screen.queryByText('Save draft')).toBeNull()
  expect(screen.getByDisplayValue('Orders')).toBeDefined()
  click('Redo')
  expect(screen.getByDisplayValue('Revised')).toBeDefined()
  click('Undo')
  change('amount label', 'Total')
  expect((screen.getByRole('button', { name: 'Redo' }) as HTMLButtonElement).disabled).toBe(true)
  state.draft.generation = '4'
  state.draft.content = definition.replace('Orders', 'Replacement')
  fireEvent.focus(window)
  await screen.findByDisplayValue('Replacement')
  expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true)
  expect(writes).toHaveLength(0)
})

test('Studio saves exact generation, digest, changed labels and reason', async () => {
  render(<Studio />)
  await screen.findByLabelText('Orders title')
  change('Orders title','Sales')
  change('amount label','Price')
  click('Save draft')
  change('Reason','   Clearer title  ')
  click('Confirm')
  await screen.findByText('Save draft completed.')
  expect(writes[0]).toMatchObject({ action:'save', reason:'Clearer title', generation:'3', digest, revision:'2' })
  expect(JSON.stringify(writes[0])).toContain('Sales')
})

test('Studio closes a pending save and removes local edits when the author loses the configurator role', async () => {
  render(<Studio />)
  await screen.findByLabelText('Orders title')
  change('Orders title', 'Private edit')
  click('Save draft')
  change('Reason', 'Private reason')
  state.roles = ['SECURITY']
  fireEvent.focus(window)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  const title = screen.getByLabelText('Orders title') as HTMLInputElement
  expect(title.disabled).toBe(true)
  expect(title.value).toBe('Orders')
  expect(screen.queryByText('Save draft')).toBeNull()
  expect(writes).toHaveLength(0)
})

test('a rejected Studio save followed by an independent edit cannot reuse the old confirmation', async () => {
  render(<Studio />)
  await screen.findByLabelText('Orders title')
  change('Orders title','Local')
  click('Save draft')
  change('Reason','Initial change')
  studioFailure = 409
  click('Confirm')
  await screen.findByText(/Command refused/)
  expect((screen.getByLabelText('Orders title') as HTMLInputElement).value).toBe('Local')
  click('Save draft')
  change('Reason','Retry')
  state.draft.generation = '4'
  state.draft.digest = 'b'.repeat(64)
  state.draft.content = definition.replace('Orders','Independent')
  fireEvent.focus(window)
  await screen.findByDisplayValue('Independent')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(writes).toHaveLength(1)
})

test('Studio drops a stale cancellation after another publisher removes the schedule', async () => {
  state.scheduledAt = '2030-01-02T12:00:00.000Z'
  render(<Studio />)
  await screen.findByText('Cancel schedule')
  click('Cancel schedule')
  change('Reason','Postpone')
  state.scheduledAt = null
  fireEvent.focus(window)
  await screen.findByText('Schedule')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(writes).toHaveLength(0)
})

test('an older Studio response cannot reopen a revoked session', async () => {
  render(<Studio />)
  await screen.findByLabelText('Orders title')
  const delayed = new Promise<() => void>(resolve => { holdStudioRead = resolve })
  fireEvent.focus(window)
  const release = await delayed
  holdStudioRead = undefined
  denied = true
  fireEvent.focus(window)
  await screen.findByText(/Access revoked/)
  release()
  await new Promise<void>(resolve => setTimeout(resolve, 50))
  expect(screen.queryByLabelText('Orders title')).toBeNull()
  expect(screen.getByText('Sign out')).toBeDefined()
})

test.each([401,403])('Studio clears protected state when confirmation returns %i', async status => {
  render(<Studio />)
  await screen.findByText('Publish')
  click('Publish')
  change('Reason','Release')
  studioFailure = status
  click('Confirm')
  await screen.findByText(/Command refused/)
  expect(screen.getByText(status === 401 ? 'Sign in' : 'Sign out')).toBeDefined()
  expect(screen.queryByLabelText('Orders title')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(writes).toHaveLength(1)
})

test('Studio scheduling, cancellation and grant actions bind to the confirmation', async () => {
  render(<Studio />)
  await screen.findByText('Schedule')
  click('Schedule')
  change('Publish at (UTC)','2030-01-02T12:00')
  change('Reason','Release')
  state.scheduledAt = '2030-01-02T12:00:00.000Z'
  click('Confirm')
  await screen.findByText('Cancel schedule')
  expect(writes[0]).toMatchObject({ action:'schedule', scheduledAt:state.scheduledAt })
  click('Cancel schedule')
  change('Reason','Postpone')
  click('Confirm')
  await screen.findByText('Cancel schedule completed.')
  expect(writes[1]).toMatchObject({ action:'cancelSchedule', scheduledAt:state.scheduledAt })
  click('Studio access')
  change('Subject','new-user')
  click('Propose grant')
  change('Reason','Training')
  click('Confirm')
  await screen.findByText('Propose grant completed.')
  expect(writes[2]).toMatchObject({ action:'propose', subject:'new-user' })
})

test('independent reviewer can approve the required area and contributors cannot', async () => {
  state.roles = ['REVIEW_LAYOUT']
  state.draft.reviews = []
  const first = render(<Studio />)
  await screen.findByText('Review')
  click('Review')
  expect(screen.queryByText('Approve')).toBeNull()
  first.unmount()
  state.subject = 'checker'
  render(<Studio />)
  await screen.findByText('Review')
  click('Review')
  click('Approve')
  change('Reason','Checked')
  click('Confirm')
  await waitFor(() => expect(writes[0]).toMatchObject({ action:'review', area:'LAYOUT', digest }))
})

test('Studio user, role and binding changes appear in the candidate and stay unpublished', async () => {
  render(<Studio />)
  await screen.findByText('Roles and users')
  click('Roles and users')
  fireEvent.click(screen.getByText('reader', { selector: 'summary' }))
  fireEvent.click(screen.getByLabelText('Refresh'))
  change('Subject','new-reader')
  click('Add user')
  expect(screen.getByText('new-reader')).toBeDefined()
  click('Remove')
  expect(screen.queryByText('new-reader')).toBeNull()
  click('Connection')
  change('view','orders-view-next')
  click('Review')
  expect(screen.getByText(/orders-view-next/)).toBeDefined()
  expect((screen.getByRole('button',{name:'Publish'}) as HTMLButtonElement).disabled).toBe(true)
  click('Versions')
  expect(screen.getByText(/Version 1 · PUBLISHED/)).toBeDefined()
  expect(writes).toHaveLength(0)
})

test.each([['Approve','approveGrant'],['Reject','rejectGrant'],['Revoke','revoke']])(
  '%s carries the exact proposal shown in the Studio confirmation', async (button, action) => {
    render(<Studio />)
    await screen.findByText('Studio access')
    click('Studio access')
    click(button)
    const prompt = within(screen.getByRole('dialog'))
    expect(prompt.getByText(/Proposed by other · Cover team leave/)).toBeDefined()
    change('Reason','Checked the proposal')
    click('Confirm')
    await waitFor(() => expect(writes[0]).toMatchObject({ action, grantId: id, role: 'SECURITY', subject: 'someone' }))
  })

test('Studio cancellation sends no grant changes and session termination requires a reason', async () => {
  render(<Studio />)
  await screen.findByText('Studio access')
  click('Studio access')
  for (const action of ['Approve','Reject','Revoke']) {
    click(action)
    click('Cancel')
  }
  expect(writes).toHaveLength(0)
  click('Sessions')
  change('Subject',' user-5 ')
  click('End sessions')
  expect((screen.getByRole('button',{name:'Confirm'}) as HTMLButtonElement).disabled).toBe(true)
  change('Reason','Access removed')
  click('Confirm')
  await screen.findByText('End sessions completed.')
  expect(writes[0]).toMatchObject({ action:'terminate', subject:'user-5' })
  click('Audit')
  expect(screen.getByText('Recent activity')).toBeDefined()
})

test('first draft and rollback target the displayed revision and superseded version', async () => {
  Reflect.set(state,'draft',null)
  state.versions[0]!.state = 'SUPERSEDED'
  render(<Studio />)
  await screen.findByText('Create draft')
  click('Create draft')
  click('Cancel')
  click('Versions')
  click('Roll back')
  change('Reason','Restore caption')
  click('Confirm')
  await screen.findByText('Roll back completed.')
  expect(writes[0]).toMatchObject({action:'rollback',version:1,revision:'2'})
})

test('keyboard search respects open dialogs and can open help', () => {
  render(<MemoryRouter><Shell name="Studio" skip="Skip" help="Studio help" description="Author applications">
    <p>Home</p></Shell></MemoryRouter>)
  fireEvent.keyDown(window,{ ctrlKey:true, key:'k' })
  const search = screen.getByRole('searchbox')
  fireEvent.change(search,{target:{value:'no matches'}})
  expect(within(screen.getByRole('dialog')).getByRole('status')).toBeDefined()
  fireEvent.change(search,{target:{value:'help'}})
  fireEvent.click(within(screen.getByRole('dialog')).getByText('Studio help'))
  expect(screen.getByText('Author applications')).toBeDefined()
  fireEvent.keyDown(window,{metaKey:true,key:'K'})
  expect(screen.queryByRole('searchbox')).toBeNull()
})
