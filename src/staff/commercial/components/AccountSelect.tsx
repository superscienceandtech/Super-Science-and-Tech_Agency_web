import type { CommercialAccount } from '../types.ts'

export function AccountSelect({
  id,
  accounts,
  value,
  onChange,
}: {
  id: string
  accounts: CommercialAccount[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <>
      <label htmlFor={id}>Commercial account</label>
      <select id={id} required value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Select an account</option>
        {accounts.map((account) => (
          <option key={account.id} value={account.id}>
            {account.name} ({account.currency})
          </option>
        ))}
      </select>
      {accounts.length === 0 ? <p className="staff-meta">No active commercial account is available in this context.</p> : null}
    </>
  )
}
