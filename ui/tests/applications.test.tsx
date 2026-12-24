import { act, screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import '../components/startApplication'
import '../components/Shell'

test.each([
  ['Workspace', () => import('../workspace/main'), 'Published applications you can use will appear here.'],
  ['Studio', () => import('../studio/main'), 'Applications you can configure or review will appear here.'],
] as const)('%s starts in its own page', async (name, start, description) => {
  document.body.innerHTML = '<div id="root"></div>'
  const base = '/' + name.toLowerCase() + '/'
  window.history.replaceState(null, '', base)
  await act(async () => { await start() })
  expect(screen.getByRole('banner').textContent).toContain(name)
  const nav = within(screen.getByRole('navigation', { name: 'Main navigation' }))
  const current = nav.getByRole('link', { name: 'Applications', current: 'page' })
  expect(current.getAttribute('href')).toBe(base)
  expect(nav.getByRole('button', { name: name + ' help' })).toBeDefined()
  expect(screen.getByRole('link', { name: 'Skip to ' + name.toLowerCase() }).getAttribute('href')).toBe('#main-content')
  const main = within(screen.getByRole('main', { name: 'Applications' }))
  expect(main.getByRole('heading', { level: 1 }).textContent).toBe('Applications')
  expect(main.getByText(description)).toBeDefined()
  expect(screen.getByRole('status')).toBeDefined()
})
