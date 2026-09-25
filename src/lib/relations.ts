import { capabilities } from '../content/capabilities.ts'
import { industries } from '../content/industries.ts'
import { solutions } from '../content/solutions.ts'
import type { Capability, Industry, Solution } from '../content/types.ts'

export function capabilitiesFor(ids: string[]): Capability[] {
  return capabilities.filter((item) => ids.includes(item.id))
}

export function solutionsRelatedToCapability(capabilityId: string, exceptId?: string): Solution[] {
  return solutions.filter(
    (item) => item.id !== exceptId && item.relatedCapabilities.includes(capabilityId),
  )
}

export function solutionsRelatedTo(solution: Solution): Solution[] {
  return solutions.filter(
    (item) =>
      item.id !== solution.id &&
      item.relatedCapabilities.some((id) => solution.relatedCapabilities.includes(id)),
  )
}

export function industriesRelatedToCapabilities(capabilityIds: string[]): Industry[] {
  return industries.filter((item) =>
    item.relatedCapabilities.some((id) => capabilityIds.includes(id)),
  )
}
