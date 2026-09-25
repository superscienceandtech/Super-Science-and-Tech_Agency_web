import { Navigate, Route, Routes } from 'react-router'
import { ClientAuthProvider } from './auth/ClientAuthProvider.tsx'
import { RequireClientAuth } from './auth/RequireClientAuth.tsx'
import { PortalErrorBoundary } from './components/PortalErrorBoundary.tsx'
import { PortalShell } from './components/PortalShell.tsx'
import { DashboardPage } from './pages/DashboardPage.tsx'
import { DocumentsPage } from './pages/DocumentsPage.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { MessageDetailPage } from './pages/MessageDetailPage.tsx'
import { MessagesPage } from './pages/MessagesPage.tsx'
import { PortalNotFoundPage } from './pages/PortalNotFoundPage.tsx'
import { ProjectDetailPage } from './pages/ProjectDetailPage.tsx'
import { ProjectsPage } from './pages/ProjectsPage.tsx'

export function PortalApp() {
  return (
    <ClientAuthProvider>
      <PortalErrorBoundary>
        <Routes>
          <Route path="/portal/login" element={<LoginPage />} />
          <Route element={<RequireClientAuth />}>
            <Route path="/portal" element={<PortalShell />}>
              <Route index element={<DashboardPage />} />
              <Route path="projects" element={<ProjectsPage />} />
              <Route path="projects/:id" element={<ProjectDetailPage />} />
              <Route path="documents" element={<DocumentsPage />} />
              <Route path="messages" element={<MessagesPage />} />
              <Route path="messages/:id" element={<MessageDetailPage />} />
              <Route path="*" element={<PortalNotFoundPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/portal" replace />} />
        </Routes>
      </PortalErrorBoundary>
    </ClientAuthProvider>
  )
}
