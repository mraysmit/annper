import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ConfigProvider } from 'antd'
import { BrowserRouter } from 'react-router-dom'
import { theme } from './theme'
import './theme.css'
import './workbench.css'

/** Shows an application in its page's root element. */
export function startApplication(base: string, application: ReactNode) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ConfigProvider theme={theme}>
        <BrowserRouter basename={base}>{application}</BrowserRouter>
      </ConfigProvider>
    </StrictMode>,
  )
}
