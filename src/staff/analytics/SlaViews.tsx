import { useState, type FormEvent } from 'react'
import { KpiCard, KpiGrid } from '../../components/analytics/AnalyticsCharts.tsx'
import { countLabel, formatCount, formatDuration, formatRate } from '../../lib/analyticsFormat.ts'
import { userSafeError } from '../lib/errors.ts'
import { fetchSlaPolicy, saveSlaPolicy } from './api.ts'
import { BreakdownTable, Section } from './components.tsx'
import { initialSlaForm, readSlaForm, WEEKDAYS, type SlaFormValues } from './slaForm.ts'
import type { SlaAnalytics, SlaOutcome, SlaPolicyData } from './types.ts'
import { useAnalyticsQuery } from './useAnalyticsQuery.ts'

type SlaRow = SlaAnalytics['byOrganization'][number]

const minutesLabel = (minutes: number) => formatDuration(minutes * 60)

function outcomeDetail(outcome: SlaOutcome, extra = ''): string {
  return `${formatCount(outcome.met)} met, ${formatCount(outcome.breached)} breached, ${formatCount(outcome.pending)} pending${extra}`
}

/** Service-level results are shown only where an enabled policy exists; otherwise they are unavailable, never zero. */
export function SlaSection({ sla }: { sla: SlaAnalytics }) {
  const note =
    'Only tickets created in the period, on or after their organization’s policy took effect, are evaluated, in business hours of that policy, as of now. Pending tickets have no outcome yet and are not in the rate.'
  if (sla.status === 'NOT_CONFIGURED') {
    return (
      <Section title="Service levels">
        <p className="analytics-empty" role="note">
          Not configured. No organization in this scope has an enabled service-level policy, so there are no service-level results. A
          manager can set a policy after selecting a single organization above.
        </p>
      </Section>
    )
  }
  if (sla.status === 'VOLUME_LIMIT') {
    return (
      <Section title="Service levels">
        <p className="analytics-empty" role="note">
          Unavailable for this selection: more than {formatCount(sla.limit)} tickets would need evaluating. Choose a shorter period or a
          single organization.
        </p>
      </Section>
    )
  }
  const { firstResponse, resolution } = sla
  return (
    <Section title="Service levels" note={note}>
      <KpiGrid label="Service-level figures">
        <KpiCard label="Tickets evaluated" value={formatCount(sla.evaluatedTickets)} />
        {firstResponse ? (
          <KpiCard
            label="First response target met"
            value={formatRate(firstResponse.metRate)}
            detail={outcomeDetail(firstResponse)}
          />
        ) : null}
        {resolution ? (
          <KpiCard
            label="Resolution target met"
            value={formatRate(resolution.metRate)}
            detail={outcomeDetail(resolution, resolution.excluded ? `, ${formatCount(resolution.excluded)} closed without resolution (excluded)` : '')}
          />
        ) : null}
        {firstResponse ? (
          <KpiCard
            label="Average first response (business time)"
            value={formatDuration(firstResponse.averageBusinessSeconds, 'No responses yet')}
          />
        ) : null}
      </KpiGrid>
      <BreakdownTable<SlaRow>
        caption="Service levels by organization"
        rows={sla.byOrganization}
        rowKey={(row) => row.slug}
        empty="No organizations in this scope."
        columns={[
          { key: 'organization', label: 'Organization', render: (row) => row.organization },
          {
            key: 'policy',
            label: 'Policy',
            render: (row) =>
              row.policy
                ? row.policy.enabled
                  ? `First response ${minutesLabel(row.policy.firstResponseMinutes)}, resolution ${minutesLabel(row.policy.resolutionMinutes)} (${row.policy.timezone})`
                  : 'Disabled'
                : 'Not configured',
          },
          { key: 'evaluated', label: 'Evaluated', numeric: true, render: (row) => (row.configured ? formatCount(row.evaluatedTickets) : '—') },
          {
            key: 'first',
            label: 'First response met',
            render: (row) => (row.firstResponse ? `${formatRate(row.firstResponse.metRate)} (${outcomeDetail(row.firstResponse)})` : 'Unavailable'),
          },
          {
            key: 'resolution',
            label: 'Resolution met',
            render: (row) => (row.resolution ? `${formatRate(row.resolution.metRate)} (${outcomeDetail(row.resolution)})` : 'Unavailable'),
          },
        ]}
      />
    </Section>
  )
}

/** Shows, and for managers edits, the SLA policy of the one selected organization. */
export function SlaPolicyPanel({ organizationId }: { organizationId: string }) {
  const state = useAnalyticsQuery(`sla-policy:${organizationId}`, () => fetchSlaPolicy(organizationId))
  if (state.status === 'loading') return null
  if (state.status !== 'ready' || !state.data) {
    return (
      <Section title="Service-level policy">
        <p className="analytics-note">{state.message ?? 'The policy could not be loaded.'}</p>
      </Section>
    )
  }
  return <PolicyEditor organizationId={organizationId} initial={state.data} />
}

function PolicyEditor({ organizationId, initial }: { organizationId: string; initial: SlaPolicyData }) {
  const [data, setData] = useState(initial)
  const [form, setForm] = useState<SlaFormValues>(() => initialSlaForm(initial.policy, initial.organization?.timezone ?? 'UTC'))
  const [problem, setProblem] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const policy = data.policy
  const name = data.organization?.name ?? 'this organization'

  const update = (patch: Partial<SlaFormValues>) => {
    setSaved(false)
    setForm((current) => ({ ...current, ...patch }))
  }
  const updateInterval = (index: number, patch: Partial<SlaFormValues['workingHours'][number]>) =>
    update({ workingHours: form.workingHours.map((interval, at) => (at === index ? { ...interval, ...patch } : interval)) })

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const result = readSlaForm(form)
    if (!result.ok) {
      setProblem(result.problem)
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      const next = await saveSlaPolicy({ organizationId, ...result.value })
      setData(next)
      setForm(initialSlaForm(next.policy, next.organization?.timezone ?? 'UTC'))
      setSaved(true)
    } catch (error) {
      setProblem(userSafeError(error))
    } finally {
      setBusy(false)
    }
  }

  const summary = policy ? (
    <p className="analytics-note">
      {policy.enabled ? 'Enabled' : 'Disabled'}. First response within {minutesLabel(policy.firstResponseMinutes)} and resolution within{' '}
      {minutesLabel(policy.resolutionMinutes)} of business time in {policy.timezone}; {countLabel(policy.workingHours.length, 'working interval')},{' '}
      {countLabel(policy.holidays.length, 'holiday')}. Applies to tickets created from{' '}
      <time dateTime={policy.effectiveFrom}>{policy.effectiveFrom.slice(0, 16).replace('T', ' ')} UTC</time>.
    </p>
  ) : (
    <p className="analytics-note">No policy is set for {name}.</p>
  )

  if (!data.canManage) {
    return <Section title={`Service-level policy: ${name}`}>{summary}</Section>
  }

  return (
    <Section title={`Service-level policy: ${name}`}>
      {summary}
      <form className="analytics-form" onSubmit={submit} noValidate aria-label="Service-level policy">
        <p className="analytics-note">
          Saving any change restarts evaluation: only tickets created after the save are measured against the new policy. Earlier tickets are
          not re-scored.
        </p>
        <label className="analytics-check">
          <input type="checkbox" checked={form.enabled} onChange={(event) => update({ enabled: event.target.checked })} /> Policy enabled
        </label>
        <div className="analytics-form-grid">
          <div>
            <label htmlFor="sla-timezone">Timezone (IANA)</label>
            <input id="sla-timezone" value={form.timezone} maxLength={64} onChange={(event) => update({ timezone: event.target.value })} />
          </div>
          <div>
            <label htmlFor="sla-first">First response target (minutes)</label>
            <input
              id="sla-first"
              inputMode="numeric"
              value={form.firstResponseMinutes}
              onChange={(event) => update({ firstResponseMinutes: event.target.value })}
            />
          </div>
          <div>
            <label htmlFor="sla-resolution">Resolution target (minutes)</label>
            <input
              id="sla-resolution"
              inputMode="numeric"
              value={form.resolutionMinutes}
              onChange={(event) => update({ resolutionMinutes: event.target.value })}
            />
          </div>
        </div>
        <fieldset className="analytics-fieldset">
          <legend>Working hours</legend>
          {form.workingHours.map((interval, index) => (
            <div className="analytics-interval" key={index}>
              <select
                aria-label={`Interval ${index + 1} day`}
                value={interval.day}
                onChange={(event) => updateInterval(index, { day: Number(event.target.value) })}
              >
                {WEEKDAYS.map((weekday) => (
                  <option key={weekday.day} value={weekday.day}>
                    {weekday.label}
                  </option>
                ))}
              </select>
              <input
                aria-label={`Interval ${index + 1} start`}
                value={interval.start}
                maxLength={5}
                placeholder="09:00"
                onChange={(event) => updateInterval(index, { start: event.target.value })}
              />
              <span aria-hidden="true">to</span>
              <input
                aria-label={`Interval ${index + 1} end`}
                value={interval.end}
                maxLength={5}
                placeholder="17:00"
                onChange={(event) => updateInterval(index, { end: event.target.value })}
              />
              <button
                type="button"
                className="button button-small button-quiet"
                aria-label={`Remove interval ${index + 1}`}
                onClick={() => update({ workingHours: form.workingHours.filter((_, at) => at !== index) })}
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button button-small button-quiet"
            disabled={form.workingHours.length >= 28}
            onClick={() => update({ workingHours: [...form.workingHours, { day: 1, start: '09:00', end: '17:00' }] })}
          >
            Add interval
          </button>
        </fieldset>
        <div>
          <label htmlFor="sla-holidays">Holidays (YYYY-MM-DD, one per line)</label>
          <textarea id="sla-holidays" rows={3} value={form.holidays} onChange={(event) => update({ holidays: event.target.value })} />
        </div>
        {problem ? (
          <p className="analytics-range-problem" role="alert">
            {problem}
          </p>
        ) : null}
        {saved ? (
          <p className="analytics-note" role="status">
            Saved.
          </p>
        ) : null}
        <button className="button button-small" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save policy'}
        </button>
      </form>
    </Section>
  )
}
