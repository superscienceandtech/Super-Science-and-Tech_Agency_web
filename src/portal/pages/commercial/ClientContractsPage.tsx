import { Link, useParams } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, formatDay } from '../../../lib/commercialFormat.ts'
import { useClientAuth } from '../../auth/ClientAuthContext.ts'
import { EmptyState } from '../../components/EmptyState.tsx'
import { ErrorState } from '../../components/ErrorState.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { usePortalQuery } from '../../hooks/usePortalQuery.ts'
import { formatDate } from '../../lib/format.ts'
import { canReadContracts, canReadProposals } from '../../lib/permissions.ts'
import { getClientContract, isDocumentNumber, listClientContracts } from '../../commercial/api.ts'
import { ClientPager, CommercialGate } from '../../commercial/components.tsx'
import { commercialTone } from '../../commercial/tone.ts'
import { useClientPage } from '../../commercial/useClientPage.ts'

export function ClientContractsPage() {
  return (
    <section className="portal-page">
      <PageMeta path="/portal/contracts" />
      <p className="portal-kicker">Billing</p>
      <h1>Contracts</h1>
      <p className="portal-lede">
        Contract status as recorded by your agency. Signing happens outside this portal; there is no electronic signature here.
      </p>
      <CommercialGate permission="portal.contracts.read" what="contracts">
        <ContractList />
      </CommercialGate>
    </section>
  )
}

function ContractList() {
  const { session } = useClientAuth()
  const list = useClientPage('client-contracts', canReadContracts(session), listClientContracts)
  if (list.status === 'loading') return <LoadingState label="Loading contracts" />
  if (list.status === 'error') return <ErrorState message={list.error ?? 'Contracts could not be loaded.'} onRetry={list.reload} />
  if (list.status === 'empty' || !list.data) {
    return <EmptyState title="No contracts yet" body="No contract has been shared with this organization." />
  }
  return (
    <>
      <ul className="portal-card-list">
        {list.data.data.map((contract) => (
          <li key={contract.number} className="portal-card">
            <div className="portal-card-head">
              <h2>
                <Link to={`/portal/contracts/${contract.number}`}>
                  {contract.number} · {contract.title}
                </Link>
              </h2>
              <StatusBadge label={commercialStatusLabel(contract.status)} tone={commercialTone(contract.status)} />
            </div>
            <p className="portal-meta">
              {contract.startDate ? `${formatDay(contract.startDate)} to ${formatDay(contract.endDate)}` : 'Term not set'}
              {contract.signedAt ? ` · Signed ${formatDate(contract.signedAt)}` : ''}
            </p>
          </li>
        ))}
      </ul>
      <ClientPager meta={list.data.meta} onPage={list.setPage} label="Contracts" />
    </>
  )
}

export function ClientContractDetailPage() {
  const { number = '' } = useParams()
  return (
    <section className="portal-page">
      <PageMeta path={`/portal/contracts/${number}`} />
      <p className="portal-kicker">
        <Link to="/portal/contracts">Contracts</Link>
      </p>
      <CommercialGate permission="portal.contracts.read" what="contracts">
        <ContractDetail number={number} />
      </CommercialGate>
    </section>
  )
}

function ContractDetail({ number }: { number: string }) {
  const { session, scopeKey } = useClientAuth()
  const valid = isDocumentNumber(number, 'CON')
  const query = usePortalQuery(
    `client-contract:${scopeKey}:${number}`,
    () => (valid ? getClientContract(number) : Promise.resolve(null)),
    (value) => value === null,
  )
  if (!valid || query.status === 'empty') {
    return <EmptyState title="Contract not available" body="This contract does not exist in the current organization." />
  }
  if (query.status === 'loading') return <LoadingState label="Loading contract" />
  if (query.status === 'error' || !query.data) {
    return <ErrorState message={query.error ?? 'This contract is not available.'} onRetry={query.reload} />
  }
  const contract = query.data
  return (
    <>
      <div className="portal-card-head">
        <h1>
          {contract.number} · {contract.title}
        </h1>
        <StatusBadge label={commercialStatusLabel(contract.status)} tone={commercialTone(contract.status)} />
      </div>
      <dl className="portal-facts">
        <div>
          <dt>Account</dt>
          <dd>{contract.accountName}</dd>
        </div>
        <div>
          <dt>Proposal</dt>
          <dd>
            {contract.proposalNumber && canReadProposals(session) ? (
              <Link to={`/portal/proposals/${contract.proposalNumber}`}>{contract.proposalNumber}</Link>
            ) : (
              (contract.proposalNumber ?? 'None')
            )}
          </dd>
        </div>
        <div>
          <dt>Effective</dt>
          <dd>{formatDay(contract.effectiveDate)}</dd>
        </div>
        <div>
          <dt>Term</dt>
          <dd>
            {formatDay(contract.startDate)} to {formatDay(contract.endDate)}
          </dd>
        </div>
        <div>
          <dt>Shared</dt>
          <dd>{formatDate(contract.sharedAt)}</dd>
        </div>
        <div>
          <dt>Signed</dt>
          <dd>{contract.signedAt ? formatDate(contract.signedAt) : 'Not yet recorded'}</dd>
        </div>
      </dl>
    </>
  )
}
