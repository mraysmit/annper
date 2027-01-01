import { createServer } from 'node:http'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Studio } from '../studio/Studio'
import type { Studio as State, StudioCommand } from '../client/hub'

declare const jsdom: { reconfigure(options: { url: string }): void }

configure({ asyncUtilTimeout: 4000 })
HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
HTMLDialogElement.prototype.close ??= function () { this.open = false }

const content = JSON.stringify({ policy: { screens: [], roles: [], users: [] } })
const scheduledAt = '2030-01-02T12:00:00Z'
let state: State
let commands: StudioCommand[]
let server: ReturnType<typeof createServer>

beforeEach(async () => {
  state = {
    subject: 'author', roles: ['CONFIGURATOR'], revision: '7', template: content, published: content,
    history: [], grants: [], canPreview: false, scheduledAt,
    impact: { addedUsers: 2, removedUsers: 1, changedUsers: 3 },
    versions: [{ number: 3, state: 'PUBLISHED', digest: 'published' },
      { number: 2, state: 'WITHDRAWN', digest: 'withdrawn' },
      { number: 1, state: 'SUPERSEDED', digest: 'previous' }],
    draft: { generation: '9', digest: 'candidate', content, contributors: ['author'], areas: ['SECURITY'],
      reviews: [{ area: 'SECURITY', reason: 'Checked', reviewer: 'security' }] },
  }
  commands = []
  server = createServer(async (req, res) => {
    if (req.url !== '/api/v1/studio') return res.writeHead(404).end()
    if (req.method === 'POST') {
      let body = ''
      for await (const chunk of req) body += chunk
      commands.push(JSON.parse(body))
    }
    res.writeHead(200, { 'Content-Type': 'application/json', 'X-Correlation-ID': crypto.randomUUID() })
    res.end(JSON.stringify(state))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing HTTP port')
  jsdom.reconfigure({ url: 'http://127.0.0.1:' + address.port + '/studio/' })
})

afterEach(() => { cleanup(); server.closeAllConnections(); server.close() })

const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => fireEvent.click(button(name))

test.each([['Withdraw','withdraw',3,'published'], ['Roll back','rollback',1,'previous']] as const)(
  '%s identifies the exact version, draft, environment and pending schedule', async (label, action, version, digest) => {
    render(<Studio />)
    fireEvent.click(await screen.findByText('Versions'))
    click(label)
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByText('Version ' + version + ' · ' + digest)).toBeDefined()
    expect(dialog.getByText('Operations Hub (ops) · ' + location.origin)).toBeDefined()
    expect(dialog.getByText(/cancels the scheduled publication/)).toBeDefined()
    expect(dialog.getByText('Scheduled for ' + scheduledAt)).toBeDefined()
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: '  ' } })
    expect((button('Confirm') as HTMLButtonElement).disabled).toBe(true)
    click('Cancel')
    expect(commands).toEqual([])
    click(label)
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: ' Recheck access ' } })
    click('Confirm')
    await waitFor(() => expect(commands).toEqual([{ action, version, revision: '7', generation: '9',
      digest: 'candidate', scheduledAt, reason: 'Recheck access' }]))
  })

test('a changed queue closes the withdrawal dialog, and reviewers cannot withdraw or roll back', async () => {
  render(<Studio />)
  fireEvent.click(await screen.findByText('Versions'))
  click('Withdraw')
  state.scheduledAt = null
  fireEvent(window, new Event('focus'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  state.roles = ['REVIEW_SECURITY']
  click('Refresh')
  await waitFor(() => expect(screen.queryByText('Publish')).toBeNull())
  click('Versions')
  expect(screen.queryByText('Withdraw')).toBeNull()
  expect(screen.queryByText('Roll back')).toBeNull()
  expect(commands).toEqual([])
})

test('publication confirms the active and next versions, exact candidate and effective changes', async () => {
  state.scheduledAt = null
  render(<Studio />)
  fireEvent.click(await screen.findByText('Publish'))
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getByText('Draft 9 · Replaces version 3 · Next version 4')).toBeDefined()
  expect(dialog.getByText('Review scope · SECURITY')).toBeDefined()
  expect(dialog.getByText('Application users · 2 added · 1 removed · 3 changed')).toBeDefined()
  expect(dialog.getByText('Draft definition candidate')).toBeDefined()
  fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Reviewed access' } })
  click('Confirm')
  await waitFor(() => expect(commands[0]).toMatchObject({ action: 'publish', version: 4, digest: 'candidate' }))
})

test.each(['own approval','missing impact','invalid impact'])('publication stays blocked for %s', async reason => {
  if (reason === 'own approval') state.subject = 'security'
  else state.impact = reason === 'missing impact' ? undefined : null
  state.scheduledAt = null
  render(<Studio />)
  expect((await screen.findByText('Publish')).closest('button')?.disabled).toBe(true)
  expect((button('Schedule') as HTMLButtonElement).disabled).toBe(true)
})
