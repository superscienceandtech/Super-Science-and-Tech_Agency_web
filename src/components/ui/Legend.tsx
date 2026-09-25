import { deliveryModes } from '../../content/capabilities.ts'

export function Legend() {
  return (
    <ul className="legend" aria-label="Capability delivery modes">
      {deliveryModes.map((mode) => (
        <li key={mode.id}>
          <i className={`status-${mode.id}`} aria-hidden="true" /> {mode.label}
        </li>
      ))}
    </ul>
  )
}
