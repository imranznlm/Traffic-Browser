import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ShieldOverlay } from './components/Shield'
import './styles/app.css'

const overlay = new URLSearchParams(window.location.search).get('overlay')

if (overlay === 'shield') {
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
  <StrictMode>{overlay === 'shield' ? <ShieldOverlay /> : <App />}</StrictMode>
)
