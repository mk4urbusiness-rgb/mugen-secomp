import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { loadCatalog, loadMe } from './api'
import { App } from './App'
import { ToastHost } from './ui/toast'

// Warm the caches so pages render with data straight away.
loadMe()
loadCatalog()

const elem = document.getElementById('root')!
const app = (
  <StrictMode>
    <BrowserRouter>
      <App />
      <ToastHost />
    </BrowserRouter>
  </StrictMode>
)

// Bun hot reload keeps the same React root between edits (import.meta.hot must be used directly).
if (import.meta.hot) {
  const root = (import.meta.hot.data.root ??= createRoot(elem))
  root.render(app)
} else {
  createRoot(elem).render(app)
}
