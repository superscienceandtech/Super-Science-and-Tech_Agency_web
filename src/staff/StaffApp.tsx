import { lazy, Suspense, type ComponentType } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { RequireStaffAuth } from './auth/RequireStaffAuth.tsx'
import { StaffAuthProvider } from './auth/StaffAuthProvider.tsx'
import { StaffShell } from './components/StaffShell.tsx'
import { ActivitiesPage } from './pages/ActivitiesPage.tsx'
import { CompaniesPage } from './pages/CompaniesPage.tsx'
import { CompanyDetailPage } from './pages/CompanyDetailPage.tsx'
import { ContactDetailPage } from './pages/ContactDetailPage.tsx'
import { ContactsPage } from './pages/ContactsPage.tsx'
import { DashboardPage } from './pages/DashboardPage.tsx'
import { LeadDetailPage } from './pages/LeadDetailPage.tsx'
import { LeadsPage } from './pages/LeadsPage.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { OrganizationsPage } from './pages/OrganizationsPage.tsx'
import { StaffNotFoundPage } from './pages/StaffNotFoundPage.tsx'
import { UserDetailPage } from './pages/UserDetailPage.tsx'
import { UsersPage } from './pages/UsersPage.tsx'
import { RequirePermission } from './commercial/components/RequirePermission.tsx'
import { AccountDetailPage } from './pages/commercial/AccountDetailPage.tsx'
import { AccountsPage } from './pages/commercial/AccountsPage.tsx'
import { CommercialDashboardPage } from './pages/commercial/CommercialDashboardPage.tsx'
import { ContractDetailPage } from './pages/commercial/ContractDetailPage.tsx'
import { ContractsPage } from './pages/commercial/ContractsPage.tsx'
import { InvoiceDetailPage } from './pages/commercial/InvoiceDetailPage.tsx'
import { InvoicesPage } from './pages/commercial/InvoicesPage.tsx'
import { PaymentDetailPage } from './pages/commercial/PaymentDetailPage.tsx'
import { PaymentsPage } from './pages/commercial/PaymentsPage.tsx'
import { ProposalDetailPage } from './pages/commercial/ProposalDetailPage.tsx'
import { ProposalsPage } from './pages/commercial/ProposalsPage.tsx'
import { NotificationsPage } from './pages/NotificationsPage.tsx'
import { SupportNewTicketPage } from './pages/support/SupportNewTicketPage.tsx'
import { SupportQueuePage } from './pages/support/SupportQueuePage.tsx'
import { SupportTicketDetailPage } from './pages/support/SupportTicketDetailPage.tsx'
import { LoadingState } from './components/LoadingState.tsx'

// Analytics code, charts, and report tooling load only when an analytics route is entered.
const AnalyticsLayout = lazy(() => import('./pages/analytics/AnalyticsLayout.tsx').then((m) => ({ default: m.AnalyticsLayout })))
const AnalyticsDashboardPage = lazy(() =>
  import('./pages/analytics/AnalyticsDashboardPage.tsx').then((m) => ({ default: m.AnalyticsDashboardPage })),
)
const CrmAnalyticsPage = lazy(() => import('./pages/analytics/CrmAnalyticsPage.tsx').then((m) => ({ default: m.CrmAnalyticsPage })))
const ProjectAnalyticsPage = lazy(() =>
  import('./pages/analytics/ProjectAnalyticsPage.tsx').then((m) => ({ default: m.ProjectAnalyticsPage })),
)
const SupportAnalyticsPage = lazy(() =>
  import('./pages/analytics/SupportAnalyticsPage.tsx').then((m) => ({ default: m.SupportAnalyticsPage })),
)
const CommercialAnalyticsPage = lazy(() =>
  import('./pages/analytics/CommercialAnalyticsPage.tsx').then((m) => ({ default: m.CommercialAnalyticsPage })),
)
const StaffOperationsPage = lazy(() =>
  import('./pages/analytics/StaffOperationsPage.tsx').then((m) => ({ default: m.StaffOperationsPage })),
)
const AnalyticsReportsPage = lazy(() =>
  import('./pages/analytics/AnalyticsReportsPage.tsx').then((m) => ({ default: m.AnalyticsReportsPage })),
)

/** Each analytics page has its own boundary so the tabs and period controls stay visible while a page loads. */
function analyticsPage(Page: ComponentType) {
  return (
    <Suspense fallback={<LoadingState label="Loading analytics" />}>
      <Page />
    </Suspense>
  )
}

export function StaffApp() {
  return (
    <StaffAuthProvider>
      <Routes>
        <Route path="/staff/login" element={<LoginPage />} />
        <Route element={<RequireStaffAuth />}>
          <Route path="/staff" element={<StaffShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="leads" element={<LeadsPage />} />
            <Route path="leads/:id" element={<LeadDetailPage />} />
            <Route path="companies" element={<CompaniesPage />} />
            <Route path="companies/:id" element={<CompanyDetailPage />} />
            <Route path="contacts" element={<ContactsPage />} />
            <Route path="contacts/:id" element={<ContactDetailPage />} />
            <Route path="activities" element={<ActivitiesPage />} />
            <Route path="organizations" element={<OrganizationsPage />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="users/:id" element={<UserDetailPage />} />
            <Route path="commercial" element={<CommercialDashboardPage />} />
            <Route path="commercial/accounts" element={<RequirePermission permission="commercial.accounts.read"><AccountsPage /></RequirePermission>} />
            <Route path="commercial/accounts/:id" element={<RequirePermission permission="commercial.accounts.read"><AccountDetailPage /></RequirePermission>} />
            <Route path="commercial/proposals" element={<RequirePermission permission="commercial.proposals.read"><ProposalsPage /></RequirePermission>} />
            <Route path="commercial/proposals/:id" element={<RequirePermission permission="commercial.proposals.read"><ProposalDetailPage /></RequirePermission>} />
            <Route path="commercial/contracts" element={<RequirePermission permission="commercial.contracts.read"><ContractsPage /></RequirePermission>} />
            <Route path="commercial/contracts/:id" element={<RequirePermission permission="commercial.contracts.read"><ContractDetailPage /></RequirePermission>} />
            <Route path="commercial/invoices" element={<RequirePermission permission="commercial.invoices.read"><InvoicesPage /></RequirePermission>} />
            <Route path="commercial/invoices/:id" element={<RequirePermission permission="commercial.invoices.read"><InvoiceDetailPage /></RequirePermission>} />
            <Route path="commercial/payments" element={<RequirePermission permission="commercial.payments.read"><PaymentsPage /></RequirePermission>} />
            <Route path="commercial/payments/:id" element={<RequirePermission permission="commercial.payments.read"><PaymentDetailPage /></RequirePermission>} />
            <Route path="support" element={<RequirePermission permission="support.tickets.read"><SupportQueuePage /></RequirePermission>} />
            <Route path="support/new" element={<RequirePermission permission="support.tickets.create"><SupportNewTicketPage /></RequirePermission>} />
            <Route path="support/:id" element={<RequirePermission permission="support.tickets.read"><SupportTicketDetailPage /></RequirePermission>} />
            <Route path="analytics" element={analyticsPage(AnalyticsLayout)}>
              <Route index element={analyticsPage(AnalyticsDashboardPage)} />
              <Route path="crm" element={analyticsPage(CrmAnalyticsPage)} />
              <Route path="projects" element={analyticsPage(ProjectAnalyticsPage)} />
              <Route path="support" element={analyticsPage(SupportAnalyticsPage)} />
              <Route path="commercial" element={analyticsPage(CommercialAnalyticsPage)} />
              <Route path="staff" element={analyticsPage(StaffOperationsPage)} />
              <Route path="reports" element={analyticsPage(AnalyticsReportsPage)} />
            </Route>
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="404" element={<StaffNotFoundPage />} />
            <Route path="*" element={<StaffNotFoundPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/staff" replace />} />
      </Routes>
    </StaffAuthProvider>
  )
}
