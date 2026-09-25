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
            <Route path="404" element={<StaffNotFoundPage />} />
            <Route path="*" element={<StaffNotFoundPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/staff" replace />} />
      </Routes>
    </StaffAuthProvider>
  )
}
