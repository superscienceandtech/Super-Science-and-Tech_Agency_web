import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { ClientAuthProvider } from './auth/ClientAuthProvider.tsx'
import { RequireClientAuth } from './auth/RequireClientAuth.tsx'
import { PortalErrorBoundary } from './components/PortalErrorBoundary.tsx'
import { PortalShell } from './components/PortalShell.tsx'
import { DashboardPage } from './pages/DashboardPage.tsx'
import { DocumentsPage } from './pages/DocumentsPage.tsx'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { ResetPasswordPage } from './pages/ResetPasswordPage.tsx'
import { SecurityPage } from './pages/SecurityPage.tsx'
import { MessageDetailPage } from './pages/MessageDetailPage.tsx'
import { MessagesPage } from './pages/MessagesPage.tsx'
import { PortalNotFoundPage } from './pages/PortalNotFoundPage.tsx'
import { ProjectDetailPage } from './pages/ProjectDetailPage.tsx'
import { ProjectsPage } from './pages/ProjectsPage.tsx'
import { ClientContractDetailPage, ClientContractsPage } from './pages/commercial/ClientContractsPage.tsx'
import { ClientInvoiceDetailPage, ClientInvoicesPage } from './pages/commercial/ClientInvoicesPage.tsx'
import { ClientPaymentsPage } from './pages/commercial/ClientPaymentsPage.tsx'
import { ClientProposalDetailPage, ClientProposalsPage } from './pages/commercial/ClientProposalsPage.tsx'
import { CommercialOverviewPage } from './pages/commercial/CommercialOverviewPage.tsx'
import { NotificationsPage } from './pages/NotificationsPage.tsx'
import { SupportListPage } from './pages/support/SupportListPage.tsx'
import { SupportNewPage } from './pages/support/SupportNewPage.tsx'
import { SupportTicketPage } from './pages/support/SupportTicketPage.tsx'
import { LoadingState } from './components/LoadingState.tsx'

// Analytics charts load only when the analytics page is opened.
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage.tsx').then((m) => ({ default: m.AnalyticsPage })))

export function PortalApp() {
  return (
    <ClientAuthProvider>
      <PortalErrorBoundary>
        <Routes>
          <Route path="/portal/login" element={<LoginPage />} />
          <Route path="/portal/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/portal/reset-password" element={<ResetPasswordPage />} />
          <Route element={<RequireClientAuth />}>
            <Route path="/portal" element={<PortalShell />}>
              <Route index element={<DashboardPage />} />
              <Route path="projects" element={<ProjectsPage />} />
              <Route path="projects/:id" element={<ProjectDetailPage />} />
              <Route path="documents" element={<DocumentsPage />} />
              <Route path="messages" element={<MessagesPage />} />
              <Route path="messages/:id" element={<MessageDetailPage />} />
              <Route path="commercial" element={<CommercialOverviewPage />} />
              <Route path="proposals" element={<ClientProposalsPage />} />
              <Route path="proposals/:number" element={<ClientProposalDetailPage />} />
              <Route path="contracts" element={<ClientContractsPage />} />
              <Route path="contracts/:number" element={<ClientContractDetailPage />} />
              <Route path="invoices" element={<ClientInvoicesPage />} />
              <Route path="invoices/:number" element={<ClientInvoiceDetailPage />} />
              <Route path="payments" element={<ClientPaymentsPage />} />
              <Route path="support" element={<SupportListPage />} />
              <Route path="support/new" element={<SupportNewPage />} />
              <Route path="support/:number" element={<SupportTicketPage />} />
              <Route
                path="analytics"
                element={
                  <Suspense fallback={<LoadingState label="Loading analytics" />}>
                    <AnalyticsPage />
                  </Suspense>
                }
              />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="security" element={<SecurityPage />} />
              <Route path="*" element={<PortalNotFoundPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/portal" replace />} />
        </Routes>
      </PortalErrorBoundary>
    </ClientAuthProvider>
  )
}
