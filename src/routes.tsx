import { Route, Routes } from 'react-router'
import { CapabilitiesPage } from './pages/Capabilities/CapabilitiesPage.tsx'
import { CapabilityDetailPage } from './pages/Capabilities/CapabilityDetailPage.tsx'
import { CompanyPage } from './pages/Company/CompanyPage.tsx'
import { ContactPage } from './pages/Contact/ContactPage.tsx'
import { HomePage } from './pages/Home/HomePage.tsx'
import { IndustriesPage } from './pages/Industries/IndustriesPage.tsx'
import { NotFoundPage } from './pages/NotFound/NotFoundPage.tsx'
import { ProductsPage } from './pages/Products/ProductsPage.tsx'
import { ResearchPage } from './pages/Research/ResearchPage.tsx'
import { SolutionDetailPage } from './pages/Solutions/SolutionDetailPage.tsx'
import { SolutionsPage } from './pages/Solutions/SolutionsPage.tsx'
import { TechnologyPage } from './pages/Technology/TechnologyPage.tsx'
import { WorkPage } from './pages/Work/WorkPage.tsx'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/solutions" element={<SolutionsPage />} />
      <Route path="/solutions/:slug" element={<SolutionDetailPage />} />
      <Route path="/capabilities" element={<CapabilitiesPage />} />
      <Route path="/capabilities/:slug" element={<CapabilityDetailPage />} />
      <Route path="/industries" element={<IndustriesPage />} />
      <Route path="/work" element={<WorkPage />} />
      <Route path="/research" element={<ResearchPage />} />
      <Route path="/products" element={<ProductsPage />} />
      <Route path="/technology" element={<TechnologyPage />} />
      <Route path="/company" element={<CompanyPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
