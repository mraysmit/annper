import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

/** Shows an application in its page's root element. */
export function startApplication(application: ReactNode) {
  createRoot(document.getElementById('root')!).render(<StrictMode>{application}</StrictMode>)
}
