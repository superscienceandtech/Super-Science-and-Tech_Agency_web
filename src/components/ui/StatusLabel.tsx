import { deliveryModes } from '../../content/capabilities.ts'
import type { DeliveryMode } from '../../content/types.ts'

type StatusLabelProps = {
  mode: DeliveryMode
}

export function StatusLabel({ mode }: StatusLabelProps) {
  const meta = deliveryModes.find((item) => item.id === mode)
  if (!meta) return null
  return <span className={`status-label status-${meta.id}`}>{meta.label}</span>
}
