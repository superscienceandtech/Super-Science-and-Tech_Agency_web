import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App.tsx'
import { isPortalPath } from './portal/auth/paths.ts'
import { isStaffPath } from './staff/auth/paths.ts'
import './styles/index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root')

const tree = (
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
)

const path = window.location.pathname
if (root.hasChildNodes() && !isPortalPath(path) && !isStaffPath(path)) {
  hydrateRoot(root, tree)
} else {
  createRoot(root).render(tree)
}
