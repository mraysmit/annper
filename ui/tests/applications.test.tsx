import { act } from '@testing-library/react'
import { expect, test } from 'vitest'
// Loads the shared code here, where a slow disk cannot use up a test's time limit.
import '../components/startApplication'

test.each([
  ['Workspace', () => import('../workspace/main')],
  ['Studio', () => import('../studio/main')],
])('%s starts in its page', async (name, start) => {
  document.body.innerHTML = '<div id="root"></div>'
  await act(start)
  expect(document.querySelector('h1')?.textContent).toBe(name)
})
