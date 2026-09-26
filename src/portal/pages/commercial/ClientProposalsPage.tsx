import { Link, useParams } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, formatDay, formatMoney } from '../../../lib/commercialFormat.ts'
import { useClientAuth } from '../../auth/ClientAuthContext.ts'
import { EmptyState } from '../../components/EmptyState.tsx'
import { ErrorState } from '../../components/ErrorState.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { usePortalQuery } from '../../hooks/usePortalQuery.ts'
import { formatDate } from '../../lib/format.ts'
import { canReadProposals } from '../../lib/permissions.ts'
import { getClientProposal, isDocumentNumber, listClientProposals } from '../../commercial/api.ts'
import { ClientLineItems, ClientPager, ClientTotals, CommercialGate } from '../../commercial/components.tsx'
import { commercialTone } from '../../commercial/tone.ts'
import { useClientPage } from '../../commercial/useClientPage.ts'

export function ClientProposalsPage() {
  return (
    <section className="portal-page">
      <PageMeta path="/portal/proposals" />
      <p className="portal-kicker">Billing</p>
      <h1>Proposals</h1>
      <p className="portal-lede">Proposals your agency has sent to this organization. Contact your agency to accept or discuss one.</p>
      <CommercialGate permission="portal.proposals.read" what="proposals">
        <ProposalList />
      </CommercialGate>
    </section>
  )
}

function ProposalList() {
  const { session } = useClientAuth()
  const list = useClientPage('client-proposals', canReadProposals(session), listClientProposals)
  if (list.status === 'loading') return <LoadingState label="Loading proposals" />
  if (list.status === 'error') return <ErrorState message={list.error ?? 'Proposals could not be loaded.'} onRetry={list.reload} />
  if (list.status === 'empty' || !list.data) {
    return <EmptyState title="No proposals yet" body="No proposal has been sent to this organization." />
  }
  return (
    <>
      <ul className="portal-card-list">
        {list.data.data.map((proposal) => (
          <li key={proposal.number} className="portal-card">
            <div className="portal-card-head">
              <h2>
                <Link to={`/portal/proposals/${proposal.number}`}>
                  {proposal.number} · {proposal.title}
                </Link>
              </h2>
              <StatusBadge label={commercialStatusLabel(proposal.status)} tone={commercialTone(proposal.status)} />
            </div>
            <p>
              <strong>{formatMoney(proposal.total, proposal.currency)}</strong>
            </p>
            <p className="portal-meta">
              Sent {formatDate(proposal.sentAt)}
              {proposal.validUntil ? ` · Valid until ${formatDay(proposal.validUntil)}` : ''}
            </p>
          </li>
        ))}
      </ul>
      <ClientPager meta={list.data.meta} onPage={list.setPage} label="Proposals" />
    </>
  )
}

export function ClientProposalDetailPage() {
  const { number = '' } = useParams()
  return (
    <section className="portal-page">
      <PageMeta path={`/portal/proposals/${number}`} />
      <p className="portal-kicker">
        <Link to="/portal/proposals">Proposals</Link>
      </p>
      <CommercialGate permission="portal.proposals.read" what="proposals">
        <ProposalDetail number={number} />
      </CommercialGate>
    </section>
  )
}

function ProposalDetail({ number }: { number: string }) {
  const { scopeKey } = useClientAuth()
  const valid = isDocumentNumber(number, 'PROP')
  const query = usePortalQuery(
    `client-proposal:${scopeKey}:${number}`,
    () => (valid ? getClientProposal(number) : Promise.resolve(null)),
    (value) => value === null,
  )
  if (!valid || query.status === 'empty') {
    return <EmptyState title="Proposal not available" body="This proposal does not exist in the current organization." />
  }
  if (query.status === 'loading') return <LoadingState label="Loading proposal" />
  if (query.status === 'error' || !query.data) {
    return <ErrorState message={query.error ?? 'This proposal is not available.'} onRetry={query.reload} />
  }
  const proposal = query.data
  return (
    <>
      <div className="portal-card-head">
        <h1>
          {proposal.number} · {proposal.title}
        </h1>
        <StatusBadge label={commercialStatusLabel(proposal.status)} tone={commercialTone(proposal.status)} />
      </div>
      <p className="portal-meta">
        {proposal.accountName} · Sent {formatDate(proposal.sentAt)}
        {proposal.validUntil ? ` · Valid until ${formatDay(proposal.validUntil)}` : ''}
        {proposal.acceptedAt ? ` · Accepted ${formatDate(proposal.acceptedAt)}` : ''}
        {proposal.rejectedAt ? ` · Declined ${formatDate(proposal.rejectedAt)}` : ''}
      </p>
      <ClientLineItems items={proposal.items} currency={proposal.currency} caption={`Line items for ${proposal.number}`} />
      <ClientTotals document={proposal} />
    </>
  )
}
