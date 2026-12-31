import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ShieldOverlay } from './components/Shield'
import { DownloadsPanel } from './components/DownloadsPanel'
import { ExtensionsPanel } from './components/ExtensionsPanel'
import { SiteInfoPanel } from './components/SiteInfoPanel'
import './styles/app.css'

const overlay = new URLSearchParams(window.location.search).get('overlay')

if (overlay) {
  document.documentElement.classList.add('overlay-mode')
}

// Paint the browser chrome (and the shield popover) with the active theme.
function applyTheme(theme: string): void {
  document.documentElement.dataset.theme =
    theme === 'dark' || theme === 'midnight' || theme === 'sand' ? theme : 'light'
}

void window.traffic.theme
  .get()
  .then(applyTheme)
  .catch(() => applyTheme('light'))
window.traffic.theme.onState(applyTheme)

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    {overlay === 'shield' ? (
      <ShieldOverlay />
    ) : overlay === 'downloads-panel' ? (
      <DownloadsPanel />
    ) : overlay === 'extensions-panel' ? (
      <ExtensionsPanel />
    ) : overlay === 'siteinfo-panel' ? (
      <SiteInfoPanel />
    ) : (
      <App />
    )}
  </StrictMode>
)
