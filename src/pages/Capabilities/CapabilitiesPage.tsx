import { CapabilityExplorer } from '../../components/capabilities/CapabilityExplorer.tsx'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { Breadcrumb } from '../../components/ui/Breadcrumb.tsx'

export function CapabilitiesPage() {
  return (
    <>
      <PageMeta path="/capabilities" />
      <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Capabilities' }]} />
      <CapabilityExplorer headingLevel="h1" />
    </>
  )
}
