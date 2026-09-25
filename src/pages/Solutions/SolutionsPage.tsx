import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { SolutionGrid } from '../../components/solutions/SolutionGrid.tsx'
import { Breadcrumb } from '../../components/ui/Breadcrumb.tsx'

export function SolutionsPage() {
  return (
    <>
      <PageMeta path="/solutions" />
      <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Solutions' }]} />
      <SolutionGrid headingLevel="h1" />
    </>
  )
}
