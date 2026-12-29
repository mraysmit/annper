import { createServer } from 'node:http'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Shell } from '../components/Shell'
import { Workspace } from '../workspace/Workspace'
import { Studio } from '../studio/Studio'

declare const jsdom: { reconfigure(options: { url: string }): void }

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
  subject: 'maker', revision: '2', roles: ['CONFIGURATOR','ADMIN','SECURITY','SUPPORT','DATABASE'],
  draft: { generation: '3', digest, content: definition, contributors: ['maker'], areas: ['LAYOUT'],
    reviews: [{ area: 'LAYOUT', reviewer: 'reviewer', reason: 'Verified' }] },
  template: definition, published: definition, grants: [{ subject: 'someone', role: 'SECURITY', proposer: 'other', approver: null }],
  versions: [{ number: 1, state: 'PUBLISHED', digest }], history: [], scheduledAt: null as string | null,
})
type Received = { action?: string; changes?: { action: string; fields: Record<string,unknown> }[]; key?: string }
let state = studioState()
let writes: Received[] = []
let outcome = 'COMMITTED'
let status = 'COMMITTED'
let denied = false
let invalidLayout = false
let checks = 0
let studioFailure = 0
let holdStudioRead: ((send: () => void) => void) | undefined
let server: ReturnType<typeof createServer>
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(async () => {
  state = studioState()
  writes = []
  outcome = status = 'COMMITTED'
  denied = invalidLayout = false
  checks = 0
  studioFailure = 0
  holdStudioRead = undefined
  server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://localhost')
    const path = url.pathname.split('/').slice(3).join('/')
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('X-Correlation-ID', id)
    const send = (data: unknown) => res.end(JSON.stringify(data))
    if (req.method === 'POST') {
      let body = ''
      for await (const chunk of req) body += chunk
      writes.push(JSON.parse(body))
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
      { id: 'ops', revision: '1', definitionVersion: digest, screens: layout.screens.map(s => ({ id: s.id, options })) }] })
    else if (path === 'studio') send(state)
    else if (path === 'hub/layout') send(invalidLayout ? {} : layout)
    else if (path === 'hub/customers/rows') send({ rows: customers, next: null })
    else if (path === 'hub/orders/rows') {
      const filter = url.searchParams.get('status')
      send({ rows: url.searchParams.has('id') ? [{ ...orders[0], version: '2', amount: '9.10' }]
        : orders.filter(o => !filter || filter === o.status), next: null })
    } else if (path.endsWith('/changes')) {
      if (outcome === 'DROP') { res.destroy(); return }
      send({ outcome, operation: id, rows: [{ id: 'O1', version: '2' }] })
    } else if (path === 'hub/operations') {
      checks++
      send(status === 'EMPTY' ? [] : [{ operation: id, dataset: 'orders', acceptedAt: '2026-12-28T01:00:00Z',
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
