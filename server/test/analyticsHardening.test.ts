import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { toCsv } from '../src/analytics/csv.ts'
import { resolveRange } from '../src/analytics/dateRange.ts'
import { formatCell, pdfString, renderReportPdf, winAnsi } from '../src/analytics/pdf.ts'
import { latestSlotAtOrBefore, nextSlotAfter } from '../src/analytics/reportSchedule.ts'
import { runDueSchedules } from '../src/analytics/reportScheduler.ts'
import { evaluateTickets, type TicketRow } from '../src/analytics/slaAnalytics.ts'
import { setStaffUserStatus } from '../src/auth/staffUserRepository.ts'
import { cleanupMode, CleanupRefused, executeCleanup, planCleanup } from '../src/qa/cleanup.ts'
import type { SlaPolicy } from '../src/support/slaPolicy.ts'
import { BusinessClock, businessSeconds, calendarProblem, type BusinessCalendar } from '../src/time/businessHours.ts'
import { zonedMidnight } from '../src/time/timezone.ts'
import { binary, createClientWithMembership, createStaffWithRole, createTestApp, json, TEST_CLIENT_PASSWORD, TEST_STAFF_PASSWORD } from './helpers.ts'
import { env, supportHarness, UUID, type Actor, type Body } from './supportFixtures.ts'

const ctx = await createTestApp()
after(async () => {
  await ctx.pool.end()
})

const { api, createOrg, staff, client } = supportHarness(ctx)
const q = <T extends Body = Body>(sql: string, params: unknown[] = []) => ctx.pool.query<T>(sql, params)
const insertId = async (sql: string, params: unknown[]) => (await q<{ id: string }>(sql, params)).rows[0].id
const dataOf = (response: { body: Body }) => response.body.data as Body & Record<string, any>
const staffGet = (actor: Actor, path: string) => api(actor.cookie, 'GET', `/staff/analytics/${path}`)
const auditCount = async (action: string) =>
  Number((await q<{ count: string }>('SELECT count(*)::text AS count FROM security_audit_events WHERE action = $1', [action])).rows[0].count)

const MARCH = 'preset=CUSTOM&from=2025-03-01&to=2025-03-31'

const alpha = await createOrg('Alpha Hardening', 'alpha-hardening')
const beta = await createOrg('Beta Hardening', 'beta-hardening')
const funnel = await createOrg('Funnel Org', 'funnel-org')
const slaOrg = await createOrg('SLA Org', 'sla-org')
const ops = await createOrg('Ops Org', 'ops-org')
const tzOrg = await createOrg('Dhaka Org', 'dhaka-org')
const volume = await createOrg('Volume Org', 'volume-org')

const managerA = await staff('h-manager-a@example.com', 'MANAGER', [alpha.id, funnel.id, slaOrg.id, tzOrg.id])
const managerB = await staff('h-manager-b@example.com', 'MANAGER', [beta.id])
const salesA = await staff('h-sales-a@example.com', 'SALES', [alpha.id, slaOrg.id])
const agentA = await staff('h-agent-a@example.com', 'STAFF', [alpha.id, slaOrg.id])
const viewerA = await staff('h-viewer-a@example.com', 'VIEWER', [alpha.id])
const managerOps = await staff('h-manager-ops@example.com', 'MANAGER', [ops.id])
const agentOps = await staff('h-agent-ops@example.com', 'STAFF', [ops.id])
await staff('h-outsider@example.com', 'STAFF', [beta.id])
const managerV = await staff('h-manager-v@example.com', 'MANAGER', [volume.id])
const clientA = await client('h-client-a@example.com', 'Ada Alpha', alpha.id, 'CLIENT_ADMIN')
const clientTz = await client('h-client-tz@example.com', 'Tariq Dhaka', tzOrg.id, 'CLIENT_ADMIN')
const clientSla = await client('h-client-sla@example.com', 'Sam SLA', slaOrg.id, 'CLIENT_MEMBER')

let ticketNumber = 700000
async function ticket(fields: {
  org: string
  status: string
  creator: 'CLIENT' | 'STAFF'
  createdAt: string
  resolvedAt?: string | null
  closedAt?: string | null
  clientId?: string | null
  assignedTo?: string | null
}) {
  ticketNumber += 1
  return insertId(
    `INSERT INTO support_tickets (organization_id, ticket_number, subject, status, priority, category, creator_type,
                                  created_by_client_user_id, assigned_staff_user_id, created_at, updated_at, last_message_at,
                                  resolved_at, closed_at)
     VALUES ($1, $2, 'Private ticket subject', $3, 'NORMAL', 'GENERAL', $4, $5, $6, $7, $7, $7, $8, $9) RETURNING id`,
    [
      fields.org,
      `SUP-${ticketNumber}`,
      fields.status,
      fields.creator,
      fields.creator === 'CLIENT' ? (fields.clientId ?? null) : null,
      fields.assignedTo ?? null,
      fields.createdAt,
      fields.resolvedAt ?? null,
      fields.closedAt ?? null,
    ],
  )
}

async function staffMessage(ticketId: string, staffId: string | null, at: string) {
  await q(
    `INSERT INTO support_ticket_messages (ticket_id, sender_type, sender_staff_user_id, body, created_at)
     VALUES ($1, 'STAFF', $2, 'Private reply', $3)`,
    [ticketId, staffId, at],
  )
}

async function lead(org: string | null, status: string, createdAt: string, ownerId: string | null = null) {
  return insertId(
    `INSERT INTO leads (organization_id, status, source, name, email, summary, owner_id, created_at, updated_at)
     VALUES ($1, $2, 'website', 'Fixture lead', 'fixture-lead@example.test', 'Fixture summary', $3, $4, $4) RETURNING id`,
    [org, status, ownerId, createdAt],
  )
}

async function history(leadId: string, from: string | null, to: string, at: string) {
  await q('INSERT INTO lead_status_history (lead_id, from_status, to_status, changed_at) VALUES ($1, $2, $3, $4)', [leadId, from, to, at])
}

// ---------------------------------------------------------------------------------------------
// Timezone and business-hours utilities
// ---------------------------------------------------------------------------------------------

const weekdays9to5 = (timezone: string, holidays: string[] = []): BusinessCalendar => ({
  timezone,
  intervals: [1, 2, 3, 4, 5].map((day) => ({ day, start: '09:00', end: '17:00' })),
  holidays,
})
const at = (iso: string) => new Date(iso)

test('business hours: same day, overnight, weekend, holiday, and timezone boundary', () => {
  const utc = weekdays9to5('UTC')
  // 2025-03-03 is a Monday.
  assert.equal(businessSeconds(utc, at('2025-03-03T10:00:00Z'), at('2025-03-03T12:00:00Z')), 7200, 'same day')
  assert.equal(businessSeconds(utc, at('2025-03-03T16:00:00Z'), at('2025-03-04T10:00:00Z')), 7200, 'overnight: 1 h + 1 h')
  assert.equal(businessSeconds(utc, at('2025-03-07T16:00:00Z'), at('2025-03-10T10:00:00Z')), 7200, 'Friday to Monday skips the weekend')
  assert.equal(businessSeconds(utc, at('2025-03-08T09:00:00Z'), at('2025-03-09T17:00:00Z')), 0, 'weekend only')
  const withHoliday = weekdays9to5('UTC', ['2025-03-10'])
  assert.equal(businessSeconds(withHoliday, at('2025-03-07T16:00:00Z'), at('2025-03-11T10:00:00Z')), 7200, 'holiday Monday skipped')
  assert.equal(businessSeconds(utc, at('2025-03-03T12:00:00Z'), at('2025-03-03T12:00:00Z')), 0, 'empty span')
  assert.equal(businessSeconds(utc, at('2025-03-03T12:00:00Z'), at('2025-03-03T11:00:00Z')), 0, 'reversed span')

  // Asia/Dhaka is UTC+6: 09:00–17:00 local is 03:00–11:00 UTC.
  const dhaka = weekdays9to5('Asia/Dhaka')
  assert.equal(businessSeconds(dhaka, at('2025-03-03T02:00:00Z'), at('2025-03-03T04:00:00Z')), 3600)
  // Sunday 2025-03-02 22:00 UTC is Monday 04:00 in Dhaka, before opening: the local day decides.
  assert.equal(businessSeconds(dhaka, at('2025-03-02T22:00:00Z'), at('2025-03-03T04:00:00Z')), 3600)
})

test('business hours and day boundaries across DST changes (America/New_York)', () => {
  const allDay: BusinessCalendar = {
    timezone: 'America/New_York',
    intervals: [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, start: '00:00', end: '24:00' })),
    holidays: [],
  }
  // Spring forward on 2025-03-09: the local day has 23 hours; fall back on 2025-11-02: 25 hours.
  assert.equal(zonedMidnight('2025-03-09', 'America/New_York').toISOString(), '2025-03-09T05:00:00.000Z')
  assert.equal(zonedMidnight('2025-03-10', 'America/New_York').toISOString(), '2025-03-10T04:00:00.000Z')
  assert.equal(businessSeconds(allDay, at('2025-03-09T05:00:00Z'), at('2025-03-10T04:00:00Z')), 23 * 3600)
  assert.equal(businessSeconds(allDay, at('2025-11-02T04:00:00Z'), at('2025-11-03T05:00:00Z')), 25 * 3600)
  const sunday: BusinessCalendar = { timezone: 'America/New_York', intervals: [{ day: 7, start: '09:00', end: '17:00' }], holidays: [] }
  assert.equal(businessSeconds(sunday, at('2025-03-09T00:00:00Z'), at('2025-03-10T00:00:00Z')), 8 * 3600, '09:00–17:00 EDT on the DST day')

  const clock = new BusinessClock(weekdays9to5('UTC'))
  assert.equal(clock.seconds(at('2025-03-03T08:00:00Z'), at('2025-03-03T18:00:00Z')), 8 * 3600)
  assert.equal(clock.seconds(at('2025-03-03T08:00:00Z'), at('2025-03-03T18:00:00Z')), 8 * 3600, 'memoized day intervals give the same answer')
  // Early exit for breach checks: counting stops after the first day whose total exceeds the limit.
  const capped = clock.seconds(at('2025-03-03T09:00:00Z'), at('2025-06-03T09:00:00Z'), 3600)
  assert.equal(capped, 8 * 3600, 'stops after Monday, the first day past one hour')
  assert.equal(clock.seconds(at('2025-03-03T09:00:00Z'), at('2025-03-03T09:30:00Z'), 3600), 1800, 'below the limit the exact value is returned')
})

test('calendars are validated: overlaps, bad times, bad timezones, and bad holidays are refused', () => {
  assert.equal(calendarProblem(weekdays9to5('UTC')), null)
  assert.match(calendarProblem({ ...weekdays9to5('UTC'), timezone: 'Mars/Olympus' }) ?? '', /IANA/)
  assert.match(calendarProblem({ timezone: 'UTC', intervals: [], holidays: [] }) ?? '', /At least one/)
  assert.match(
    calendarProblem({ timezone: 'UTC', intervals: [{ day: 1, start: '09:00', end: '13:00' }, { day: 1, start: '12:00', end: '17:00' }], holidays: [] }) ?? '',
    /overlap/,
  )
  assert.match(calendarProblem({ timezone: 'UTC', intervals: [{ day: 1, start: '24:00', end: '24:00' }], holidays: [] }) ?? '', /HH:MM/)
  assert.match(calendarProblem({ timezone: 'UTC', intervals: [{ day: 8, start: '09:00', end: '17:00' }], holidays: [] }) ?? '', /1 \(Monday\)/)
  assert.match(calendarProblem({ ...weekdays9to5('UTC'), holidays: ['2025-02-30'] }) ?? '', /real calendar dates/)
  assert.match(calendarProblem({ ...weekdays9to5('UTC'), holidays: ['2025-12-25', '2025-12-25'] }) ?? '', /repeat/)
})

test('periods resolve in the given IANA timezone and stay UTC by default', () => {
  const march = resolveRange({ preset: 'CUSTOM', from: '2025-03-01', to: '2025-03-31' }, at('2025-06-01T00:00:00Z'), 'Asia/Dhaka')
  assert.equal(march.start, '2025-02-28T18:00:00.000Z')
  assert.equal(march.end, '2025-03-31T18:00:00.000Z')
  assert.equal(march.timezone, 'Asia/Dhaka')
  const utc = resolveRange({ preset: 'CUSTOM', from: '2025-03-01', to: '2025-03-31' }, at('2025-06-01T00:00:00Z'))
  assert.equal(utc.start, '2025-03-01T00:00:00.000Z')
  assert.equal(utc.timezone, 'UTC')
  // 20:00 UTC on 1 March is already 2 March in Dhaka.
  const today = resolveRange({ preset: 'TODAY' }, at('2025-03-01T20:00:00Z'), 'Asia/Dhaka')
  assert.deepEqual([today.from, today.to], ['2025-03-02', '2025-03-02'])
  assert.throws(() => resolveRange({ preset: 'CUSTOM', from: '2025-03-01', to: '2025-03-02' }, at('2025-03-01T20:00:00Z'), 'UTC'), /future/)
  assert.doesNotThrow(() => resolveRange({ preset: 'CUSTOM', from: '2025-03-01', to: '2025-03-02' }, at('2025-03-01T20:00:00Z'), 'Asia/Dhaka'))
})

// ---------------------------------------------------------------------------------------------
// Organization timezone
// ---------------------------------------------------------------------------------------------

test('organization timezone: validated, audited, and used for single-organization periods only', async () => {
  await lead(tzOrg.id, 'NEW', '2025-02-28T19:00:00Z') // 1 Mar 01:00 in Dhaka
  await lead(tzOrg.id, 'NEW', '2025-03-15T12:00:00Z')
  await lead(tzOrg.id, 'NEW', '2025-03-31T20:00:00Z') // 1 Apr 02:00 in Dhaka
  const scoped = `crm?${MARCH}&organizationId=${tzOrg.id}`

  const before = dataOf(await staffGet(managerA, scoped))
  assert.equal(before.range.timezone, 'UTC', 'organizations default to UTC')
  assert.equal(before.leads.period.created, 2)
  assert.equal(before.series.points.find((point: Body) => point.start === '2025-03-31').leadsCreated, 1)

  assert.equal((await api(ctx.cookie, 'PATCH', `/organizations/${tzOrg.id}/timezone`, { timezone: 'Mars/Olympus' })).status, 400)
  assert.equal((await api(ctx.cookie, 'PATCH', `/organizations/${tzOrg.id}/timezone`, { timezone: 'Etc/Unknown+99' })).status, 400)
  assert.equal((await api(managerA.cookie, 'PATCH', `/organizations/${tzOrg.id}/timezone`, { timezone: 'Asia/Dhaka' })).status, 403)
  const changed = await api(ctx.cookie, 'PATCH', `/organizations/${tzOrg.id}/timezone`, { timezone: 'Asia/Dhaka' })
  assert.equal(changed.status, 200, JSON.stringify(changed.body))
  assert.equal(dataOf(changed).timezone, 'Asia/Dhaka')
  const audit = await q<{ metadata: Body; organization_id: string }>(
    `SELECT metadata, organization_id FROM security_audit_events WHERE action = 'ORGANIZATION_TIMEZONE_CHANGED'`,
  )
  assert.equal(audit.rows.length, 1)
  assert.equal(audit.rows[0].organization_id, tzOrg.id)
  assert.deepEqual(audit.rows[0].metadata, { fromTimezone: 'UTC', toTimezone: 'Asia/Dhaka' })
  assert.equal((await api(ctx.cookie, 'PATCH', `/organizations/${tzOrg.id}/timezone`, { timezone: 'Asia/Dhaka' })).status, 200)
  assert.equal(await auditCount('ORGANIZATION_TIMEZONE_CHANGED'), 1, 'an unchanged timezone is not re-audited')

  const afterChange = dataOf(await staffGet(managerA, scoped))
  assert.equal(afterChange.range.timezone, 'Asia/Dhaka')
  assert.equal(afterChange.leads.period.created, 2, 'the 28 Feb 19:00 UTC lead is in local March; the 31 Mar 20:00 UTC lead is not')
  assert.equal(afterChange.series.points.find((point: Body) => point.start === '2025-03-01').leadsCreated, 1)
  assert.equal(afterChange.series.points.find((point: Body) => point.start === '2025-03-31').leadsCreated, 0)

  const all = dataOf(await staffGet(managerA, `crm?${MARCH}`))
  assert.equal(all.range.timezone, 'UTC', 'several organizations never mix calendar days: UTC')
  const portal = await api(clientTz.cookie, 'GET', `/client/analytics/summary?${MARCH}`)
  assert.equal(portal.status, 200)
  assert.equal(dataOf(portal).range.timezone, 'Asia/Dhaka', 'clients see their organization timezone')
})

// ---------------------------------------------------------------------------------------------
// Lead status history
// ---------------------------------------------------------------------------------------------

const historyOf = (leadId: string) =>
  q<{ from_status: string | null; to_status: string; changed_by_staff_user_id: string | null; changed_at: Date }>(
    'SELECT from_status, to_status, changed_by_staff_user_id, changed_at FROM lead_status_history WHERE lead_id = $1 ORDER BY changed_at, id',
    [leadId],
  ).then((result) => result.rows)

test('lead history: creation records the initial status; real changes append rows; nothing else does', async () => {
  const created = await api(salesA.cookie, 'POST', '/leads', {
    name: 'History Lead',
    email: 'history-lead@example.test',
    summary: 'Tracked from creation.',
    organizationId: alpha.id,
  })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  const leadId = dataOf(created).id as string
  const leadRow = (await q<{ created_at: Date }>('SELECT created_at FROM leads WHERE id = $1', [leadId])).rows[0]
  let rows = await historyOf(leadId)
  assert.equal(rows.length, 1)
  assert.deepEqual([rows[0].from_status, rows[0].to_status, rows[0].changed_by_staff_user_id], [null, 'NEW', salesA.id])
  assert.equal(rows[0].changed_at.toISOString(), leadRow.created_at.toISOString(), 'the initial row uses the creation time')

  assert.equal((await api(salesA.cookie, 'PATCH', `/leads/${leadId}`, { status: 'CONTACTED' })).status, 200)
  assert.equal((await api(salesA.cookie, 'PATCH', `/leads/${leadId}`, { status: 'CONTACTED' })).status, 200)
  assert.equal((await api(salesA.cookie, 'PATCH', `/leads/${leadId}`, { summary: 'Only the summary changed.' })).status, 200)
  rows = await historyOf(leadId)
  assert.deepEqual(
    rows.map((row) => [row.from_status, row.to_status]),
    [
      [null, 'NEW'],
      ['NEW', 'CONTACTED'],
    ],
    'an unchanged status or another field does not create history',
  )

  const inquiry = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    cookie: '',
    body: {
      name: 'Public Visitor',
      email: 'history-inquiry@example.test',
      company: 'Visitors Ltd',
      projectType: 'Software',
      industry: 'Research',
      timeline: 'Exploratory',
      problem: 'Need help.',
      consent: true,
      source: 'website',
      formStartedAt: Date.now() - 5000,
    },
  })
  assert.equal(inquiry.status, 201, JSON.stringify(inquiry.body))
  const intake = (await q<{ id: string; created_at: Date }>(`SELECT id, created_at FROM leads WHERE email = 'history-inquiry@example.test'`)).rows[0]
  const intakeRows = await historyOf(intake.id)
  assert.equal(intakeRows.length, 1)
  assert.deepEqual([intakeRows[0].from_status, intakeRows[0].to_status, intakeRows[0].changed_by_staff_user_id], [null, 'NEW', null])
  assert.equal(intakeRows[0].changed_at.toISOString(), intake.created_at.toISOString())

  const constraint = await q(`SELECT 1`).then(() =>
    q(`INSERT INTO lead_status_history (lead_id, from_status, to_status) VALUES ($1, 'NEW', 'NEW')`, [leadId]).catch((error: { code?: string }) => error.code),
  )
  assert.equal(constraint, '23514', 'from and to must differ')
})

test('lead history: a failed history write rolls back the status change, activity, and audit event', async () => {
  const created = await api(salesA.cookie, 'POST', '/leads', {
    name: 'Rollback Lead',
    email: 'rollback-lead@example.test',
    summary: 'Must not change.',
    organizationId: alpha.id,
  })
  const leadId = dataOf(created).id as string
  const activities = async () => Number((await q<{ c: string }>('SELECT count(*)::text AS c FROM activities WHERE lead_id = $1', [leadId])).rows[0].c)
  const audits = async () =>
    Number((await q<{ c: string }>('SELECT count(*)::text AS c FROM security_audit_events WHERE resource_id = $1', [leadId])).rows[0].c)
  const activitiesBefore = await activities()
  const auditsBefore = await audits()

  await q(`CREATE FUNCTION p141_fail_history() RETURNS trigger LANGUAGE plpgsql AS $$
           BEGIN
             IF NEW.to_status IN ('DISCOVERY', 'PROPOSAL') THEN RAISE EXCEPTION 'history write failed (test)'; END IF;
             RETURN NEW;
           END $$`)
  await q('CREATE TRIGGER p141_fail_history BEFORE INSERT ON lead_status_history FOR EACH ROW EXECUTE FUNCTION p141_fail_history()')
  try {
    const patched = await api(salesA.cookie, 'PATCH', `/leads/${leadId}`, { status: 'DISCOVERY' })
    assert.equal(patched.status, 500)
    const createdFailing = await api(salesA.cookie, 'POST', '/leads', {
      name: 'Never Created',
      email: 'never-created@example.test',
      summary: 'History fails on create.',
      status: 'PROPOSAL',
      organizationId: alpha.id,
    })
    assert.equal(createdFailing.status, 500)
  } finally {
    await q('DROP TRIGGER p141_fail_history ON lead_status_history')
    await q('DROP FUNCTION p141_fail_history()')
  }
  const status = (await q<{ status: string }>('SELECT status FROM leads WHERE id = $1', [leadId])).rows[0].status
  assert.equal(status, 'NEW', 'the status change rolled back')
  assert.equal(await activities(), activitiesBefore, 'no status activity was written')
  assert.equal(await audits(), auditsBefore, 'no audit event was written')
  assert.deepEqual((await historyOf(leadId)).map((row) => row.to_status), ['NEW'])
  const ghost = await q(`SELECT 1 FROM leads WHERE email = 'never-created@example.test'`)
  assert.equal(ghost.rows.length, 0, 'a lead is never created without its initial history row')
})

// ---------------------------------------------------------------------------------------------
// Funnel and stage dwell
// ---------------------------------------------------------------------------------------------

const f1 = await lead(funnel.id, 'QUALIFIED', '2025-03-01T10:00:00Z')
await history(f1, null, 'NEW', '2025-03-01T10:00:00Z')
await history(f1, 'NEW', 'CONTACTED', '2025-03-03T10:00:00Z')
await history(f1, 'CONTACTED', 'QUALIFIED', '2025-03-06T10:00:00Z')
const f2 = await lead(funnel.id, 'LOST', '2025-03-02T10:00:00Z')
await history(f2, null, 'NEW', '2025-03-02T10:00:00Z')
await history(f2, 'NEW', 'CONTACTED', '2025-03-04T10:00:00Z')
await history(f2, 'CONTACTED', 'LOST', '2025-03-05T10:00:00Z')
const f3 = await lead(funnel.id, 'NEW', '2025-03-10T10:00:00Z')
await history(f3, null, 'NEW', '2025-03-10T10:00:00Z')
const f4 = await lead(funnel.id, 'CONTACTED', '2025-02-20T10:00:00Z')
await history(f4, null, 'NEW', '2025-02-20T10:00:00Z')
await history(f4, 'NEW', 'CONTACTED', '2025-03-02T10:00:00Z')
await lead(funnel.id, 'NEW', '2024-06-01T10:00:00Z') // created before tracking: untracked, never estimated

const DAY = 86_400
const zeroStages = { NEW: 0, CONTACTED: 0, QUALIFIED: 0, DISCOVERY: 0, PROPOSAL: 0, WON: 0, LOST: 0 }

test('funnel: entries, exits, transitions, cohort conversion, and dwell are exact and SQL-aggregated', async () => {
  const response = await staffGet(managerA, `crm?${MARCH}&organizationId=${funnel.id}`)
  assert.equal(response.status, 200, JSON.stringify(response.body))
  const stageHistory = dataOf(response).stageHistory
  assert.equal(stageHistory.trackingSince, '2025-02-20T10:00:00.000Z')
  assert.equal(stageHistory.untrackedLeads, 1)
  assert.equal(stageHistory.recordedChangesInPeriod, 8)
  assert.deepEqual(stageHistory.transitions, [
    { from: 'NEW', to: 'CONTACTED', count: 3 },
    { from: 'CONTACTED', to: 'QUALIFIED', count: 1 },
    { from: 'CONTACTED', to: 'LOST', count: 1 },
  ])
  assert.deepEqual(stageHistory.conversions, [
    { from: 'NEW', to: 'CONTACTED', rate: { numerator: 2, denominator: 3, percent: 66.7 } },
    { from: 'CONTACTED', to: 'QUALIFIED', rate: { numerator: 1, denominator: 3, percent: 33.3 } },
    { from: 'CONTACTED', to: 'LOST', rate: { numerator: 1, denominator: 3, percent: 33.3 } },
  ])
  const stage = (name: string) => stageHistory.stages.find((row: Body) => row.stage === name)
  assert.deepEqual(stageHistory.stages.map((row: Body) => row.stage), Object.keys(zeroStages))

  const fresh = stage('NEW')
  assert.equal(fresh.entered, 3, 'f1, f2, f3 entered NEW in March; f4 entered in February')
  assert.equal(fresh.exited, 3, 'f1, f2, and f4 left NEW in March')
  assert.deepEqual(fresh.cohort, { entries: 3, movedOn: 2, stillInStage: 1, next: { ...zeroStages, CONTACTED: 2 } })
  // Ended in March: f1 2 d, f2 2 d, f4 10 d (entered in February, left in March).
  assert.deepEqual(fresh.completedStays, { count: 3, averageSeconds: (2 * DAY + 2 * DAY + 10 * DAY) / 3, medianSeconds: 2 * DAY })
  assert.equal(fresh.currentStays.count, 1, 'f3 is still NEW')
  assert.ok(fresh.currentStays.averageElapsedSeconds > 0)

  const contacted = stage('CONTACTED')
  assert.equal(contacted.entered, 3)
  assert.equal(contacted.exited, 2)
  assert.deepEqual(contacted.cohort, { entries: 3, movedOn: 2, stillInStage: 1, next: { ...zeroStages, QUALIFIED: 1, LOST: 1 } })
  assert.deepEqual(contacted.completedStays, { count: 2, averageSeconds: 2 * DAY, medianSeconds: 2 * DAY })
  assert.equal(contacted.currentStays.count, 1, 'f4 is still CONTACTED')

  assert.deepEqual(stage('QUALIFIED').completedStays, { count: 0, averageSeconds: null, medianSeconds: null })
  assert.equal(stage('QUALIFIED').currentStays.count, 1)
  assert.deepEqual(stage('PROPOSAL').currentStays, { count: 0, averageElapsedSeconds: null })
  assert.equal(stage('LOST').currentStays, null, 'no "time so far" for final stages')
  assert.equal(stage('WON').currentStays, null)
  assert.equal(stage('LOST').entered, 1)

  const april = dataOf(await staffGet(managerA, `crm?preset=CUSTOM&from=2025-04-01&to=2025-04-30&organizationId=${funnel.id}`)).stageHistory
  assert.equal(april.recordedChangesInPeriod, 0)
  assert.deepEqual(april.transitions, [])
  assert.deepEqual(april.conversions, [])
  assert.equal(april.trackingSince, '2025-02-20T10:00:00.000Z')

  const beta = await staffGet(managerB, `crm?${MARCH}&organizationId=${funnel.id}`)
  assert.equal(beta.status, 400, 'lead history A -> B: a forged organization is refused, not zeroed')
  const betaAll = dataOf(await staffGet(managerB, `crm?${MARCH}`)).stageHistory
  assert.equal(betaAll.stages.find((row: Body) => row.stage === 'NEW').entered, 0, 'Beta sees none of the Funnel history')
})

// ---------------------------------------------------------------------------------------------
// SLA policy and analytics
// ---------------------------------------------------------------------------------------------

const policyBody = {
  organizationId: slaOrg.id,
  enabled: true,
  timezone: 'UTC',
  workingHours: [1, 2, 3, 4, 5].map((day) => ({ day, start: '09:00', end: '17:00' })),
  holidays: ['2025-03-10'],
  firstResponseMinutes: 60,
  resolutionMinutes: 480,
}

test('SLA: unavailable until configured; only managers edit; policy is scoped and audited', async () => {
  const unconfigured = dataOf(await staffGet(managerA, `support?${MARCH}&organizationId=${slaOrg.id}`))
  assert.equal(unconfigured.sla.status, 'NOT_CONFIGURED')
  assert.equal(unconfigured.sla.firstResponse, null, 'never a zero when nothing is configured')
  assert.equal(unconfigured.sla.resolution, null)

  const read = await api(agentA.cookie, 'GET', `/staff/support/sla-policy?organizationId=${slaOrg.id}`)
  assert.equal(read.status, 200)
  assert.deepEqual(dataOf(read), { organization: { name: 'SLA Org', slug: 'sla-org', timezone: 'UTC' }, policy: null, canManage: false })
  assert.equal((await api(viewerA.cookie, 'GET', `/staff/support/sla-policy?organizationId=${alpha.id}`)).status, 200)
  assert.equal((await api(managerB.cookie, 'GET', `/staff/support/sla-policy?organizationId=${slaOrg.id}`)).status, 400, 'SLA policy A -> B')
  assert.equal((await api(clientSla.cookie, 'GET', `/staff/support/sla-policy?organizationId=${slaOrg.id}`)).status, 401, 'client -> staff')

  assert.equal((await api(salesA.cookie, 'PUT', '/staff/support/sla-policy', policyBody)).status, 403, 'no support.sla.manage')
  assert.equal((await api(agentA.cookie, 'PUT', '/staff/support/sla-policy', policyBody)).status, 403)
  assert.equal((await api(managerB.cookie, 'PUT', '/staff/support/sla-policy', policyBody)).status, 400, 'forged organization')
  for (const bad of [
    { ...policyBody, timezone: 'Mars/Olympus' },
    { ...policyBody, workingHours: [{ day: 1, start: '10:00', end: '09:00' }] },
    { ...policyBody, holidays: ['2025-02-30'] },
    { ...policyBody, firstResponseMinutes: 0 },
    { ...policyBody, resolutionMinutes: 1.5 },
    { ...policyBody, sql: 'DROP TABLE support_tickets' },
  ]) {
    assert.equal((await api(managerA.cookie, 'PUT', '/staff/support/sla-policy', bad)).status, 400, JSON.stringify(bad))
  }

  const saved = await api(managerA.cookie, 'PUT', '/staff/support/sla-policy', policyBody)
  assert.equal(saved.status, 200, JSON.stringify(saved.body))
  const view = dataOf(saved)
  assert.equal(view.canManage, true)
  assert.equal(view.policy.firstResponseMinutes, 60)
  assert.deepEqual(view.policy.holidays, ['2025-03-10'])
  assert.equal('organizationId' in view.policy, false)
  assert.doesNotMatch(JSON.stringify(view), UUID)
  assert.equal(await auditCount('SUPPORT_SLA_POLICY_UPDATED'), 1)
  const again = dataOf(await api(managerA.cookie, 'PUT', '/staff/support/sla-policy', policyBody))
  assert.equal(again.policy.effectiveFrom, view.policy.effectiveFrom, 'saving an identical policy does not restart evaluation')
  assert.equal(await auditCount('SUPPORT_SLA_POLICY_UPDATED'), 1)

  const fresh = dataOf(await staffGet(managerA, `support?${MARCH}&organizationId=${slaOrg.id}`))
  assert.equal(fresh.sla.status, 'AVAILABLE')
  assert.equal(fresh.sla.evaluatedTickets, 0, 'tickets created before the policy took effect are never scored')
})

test('SLA: business-hours outcomes are exact; pending is excluded; closed-without-resolution is excluded', async () => {
  // Effective from 2 March: the 1 March ticket is in the period but predates the policy.
  await q(`UPDATE support_sla_policies SET effective_from = '2025-03-02T00:00:00Z' WHERE organization_id = $1`, [slaOrg.id])
  await ticket({ org: slaOrg.id, status: 'NEW', creator: 'CLIENT', clientId: clientSla.id, createdAt: '2025-03-01T12:00:00Z' })
  const t1 = await ticket({
    org: slaOrg.id,
    status: 'RESOLVED',
    creator: 'CLIENT',
    clientId: clientSla.id,
    createdAt: '2025-03-03T09:00:00Z',
    resolvedAt: '2025-03-03T15:00:00Z',
  })
  await staffMessage(t1, managerA.id, '2025-03-03T09:30:00Z')
  const t2 = await ticket({ org: slaOrg.id, status: 'OPEN', creator: 'CLIENT', clientId: clientSla.id, createdAt: '2025-03-07T16:30:00Z' })
  await staffMessage(t2, managerA.id, '2025-03-11T09:45:00Z') // Fri 30 min + holiday Monday + Tue 45 min
  await staffMessage(t2, managerA.id, '2025-03-11T10:45:00Z') // later replies do not change the first response
  await ticket({ org: slaOrg.id, status: 'RESOLVED', creator: 'STAFF', createdAt: '2025-03-12T10:00:00Z', resolvedAt: '2025-03-12T11:00:00Z' })
  await ticket({
    org: slaOrg.id,
    status: 'CLOSED',
    creator: 'CLIENT',
    clientId: clientSla.id,
    createdAt: '2025-03-13T10:00:00Z',
    closedAt: '2025-03-14T10:00:00Z',
  })
  await ticket({ org: slaOrg.id, status: 'NEW', creator: 'CLIENT', clientId: clientSla.id, createdAt: '2024-12-01T10:00:00Z' })

  const sla = dataOf(await staffGet(managerA, `support?${MARCH}&organizationId=${slaOrg.id}`)).sla
  assert.equal(sla.status, 'AVAILABLE')
  assert.equal(sla.evaluatedTickets, 4)
  assert.deepEqual(sla.firstResponse, {
    met: 1,
    breached: 2,
    pending: 0,
    metRate: { numerator: 1, denominator: 3, percent: 33.3 },
    averageBusinessSeconds: (1800 + 4500) / 2,
  })
  assert.deepEqual(sla.resolution, {
    met: 2,
    breached: 1,
    pending: 0,
    excluded: 1,
    metRate: { numerator: 2, denominator: 3, percent: 66.7 },
    averageBusinessSeconds: (21600 + 3600) / 2,
  })
  assert.equal(sla.byOrganization.length, 1)
  assert.equal(sla.byOrganization[0].configured, true)
  assert.doesNotMatch(JSON.stringify(sla), UUID)

  const period = dataOf(await staffGet(managerA, `support?${MARCH}&organizationId=${slaOrg.id}`)).tickets.period
  assert.deepEqual(period.firstResponse, { sampleSize: 2, averageSeconds: (1800 + (3 * DAY + 17 * 3600 + 15 * 60)) / 2 }, 'calendar time')

  const policy: SlaPolicy = {
    organizationId: 'x',
    enabled: true,
    timezone: 'UTC',
    workingHours: weekdays9to5('UTC').intervals,
    holidays: [],
    firstResponseMinutes: 60,
    resolutionMinutes: 480,
    effectiveFrom: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  }
  const waiting: TicketRow = {
    organization_id: 'x',
    creator_type: 'CLIENT',
    status: 'NEW',
    created_at: at('2025-03-03T09:00:00Z'),
    resolved_at: null,
    first_staff_reply_at: null,
  }
  const early = evaluateTickets(policy, [waiting], at('2025-03-03T09:30:00Z'))
  assert.deepEqual([early.first.pending, early.first.breached, early.resolution.pending], [1, 0, 1], 'inside the target: pending')
  const later = evaluateTickets(policy, [waiting], at('2025-03-03T10:30:00Z'))
  assert.deepEqual([later.first.breached, later.resolution.pending], [1, 1])
  const overnight = evaluateTickets(policy, [{ ...waiting, created_at: at('2025-03-03T16:30:00Z') }], at('2025-03-04T09:20:00Z'))
  assert.equal(overnight.first.pending, 1, 'nights do not count: 30 + 20 business minutes')

  await q('UPDATE support_sla_policies SET enabled = false WHERE organization_id = $1', [slaOrg.id])
  const disabled = dataOf(await staffGet(managerA, `support?${MARCH}&organizationId=${slaOrg.id}`)).sla
  assert.equal(disabled.status, 'NOT_CONFIGURED', 'a disabled policy is not a result')
  await q('UPDATE support_sla_policies SET enabled = true WHERE organization_id = $1', [slaOrg.id])

  const betaView = dataOf(await staffGet(managerB, `support?${MARCH}`)).sla
  assert.equal(betaView.status, 'NOT_CONFIGURED', 'Beta never sees the SLA Org policy results')
  assert.equal(betaView.byOrganization.some((row: Body) => row.slug === 'sla-org'), false)
})

test('SLA: evaluation is bounded; above the limit the result is unavailable, not partial', async () => {
  await q(
    `INSERT INTO support_sla_policies (organization_id, enabled, timezone, working_hours, holidays, first_response_minutes,
                                       resolution_minutes, effective_from)
     VALUES ($1, true, 'UTC', $2::jsonb, '{}', 60, 480, '2025-01-01T00:00:00Z')`,
    [volume.id, JSON.stringify(policyBody.workingHours)],
  )
  await q(
    `INSERT INTO support_tickets (organization_id, ticket_number, subject, status, priority, category, creator_type,
                                  created_at, updated_at, last_message_at)
     SELECT $1, 'SUP-V' || g, 'Volume', 'NEW', 'NORMAL', 'GENERAL', 'STAFF', ts, ts, ts
     FROM generate_series(1, 5001) g, LATERAL (SELECT '2025-03-05T10:00:00Z'::timestamptz + g * interval '1 second' AS ts) x`,
    [volume.id],
  )
  const sla = dataOf(await staffGet(managerV, `support?${MARCH}`)).sla
  assert.equal(sla.status, 'VOLUME_LIMIT')
  assert.equal(sla.limit, 5000)
  assert.equal(sla.firstResponse, null)
  assert.equal(sla.resolution, null)
})

// ---------------------------------------------------------------------------------------------
// Staff operations analytics
// ---------------------------------------------------------------------------------------------

await ticket({ org: ops.id, status: 'NEW', creator: 'STAFF', createdAt: '2025-03-02T10:00:00Z', assignedTo: agentOps.id })
await ticket({
  org: ops.id,
  status: 'RESOLVED',
  creator: 'STAFF',
  createdAt: '2025-03-03T10:00:00Z',
  resolvedAt: '2025-03-03T12:00:00Z',
  assignedTo: agentOps.id,
})
const opsClientTicket = await ticket({ org: ops.id, status: 'OPEN', creator: 'CLIENT', createdAt: '2025-03-05T10:00:00Z' })
await staffMessage(opsClientTicket, agentOps.id, '2025-03-05T11:00:00Z')
await staffMessage(opsClientTicket, agentOps.id, '2025-03-06T09:00:00Z')
await ticket({ org: beta.id, status: 'NEW', creator: 'STAFF', createdAt: '2025-03-02T10:00:00Z', assignedTo: agentOps.id })
const opsOpenLead = await lead(ops.id, 'CONTACTED', '2025-03-01T09:00:00Z', agentOps.id)
const opsWonLead = await lead(ops.id, 'WON', '2025-03-01T09:00:00Z', agentOps.id)
await history(opsWonLead, null, 'NEW', '2025-03-01T09:00:00Z')
await history(opsWonLead, 'NEW', 'WON', '2025-03-10T09:00:00Z')
const betaWonLead = await lead(beta.id, 'WON', '2025-03-01T09:00:00Z', agentOps.id)
await history(betaWonLead, 'NEW', 'WON', '2025-03-10T09:00:00Z')
await q(`INSERT INTO activities (lead_id, type, description, actor_staff_user_id, created_at) VALUES ($1, 'NOTE', 'Private', $2, $3)`, [
  opsOpenLead,
  agentOps.id,
  '2025-03-07T10:00:00Z',
])
await q(`INSERT INTO activities (lead_id, type, description, actor_staff_user_id, created_at) VALUES ($1, 'NOTE', 'Private', $2, $3)`, [
  opsOpenLead,
  agentOps.id,
  '2025-04-02T10:00:00Z',
])

test('staff operations: factual per-person counts, scoped to the organization, ordered by name', async () => {
  const response = await staffGet(managerOps, `staff?${MARCH}`)
  assert.equal(response.status, 200, JSON.stringify(response.body))
  const data = dataOf(response)
  assert.equal(data.truncated, false)
  assert.deepEqual(data.members, [
    {
      name: 'h-agent-ops@example.com',
      status: 'ACTIVE',
      support: {
        openAssigned: 1,
        resolvedInPeriod: 1,
        averageResolutionSeconds: 7200,
        repliesInPeriod: 2,
        firstResponsesInPeriod: 1,
        averageFirstResponseSeconds: 3600,
      },
      crm: { openLeadsOwned: 1, ownedLeadsWonInPeriod: 1, activitiesInPeriod: 1 },
    },
    {
      name: 'h-manager-ops@example.com',
      status: 'ACTIVE',
      support: {
        openAssigned: 0,
        resolvedInPeriod: 0,
        averageResolutionSeconds: null,
        repliesInPeriod: 0,
        firstResponsesInPeriod: 0,
        averageFirstResponseSeconds: null,
      },
      crm: { openLeadsOwned: 0, ownedLeadsWonInPeriod: 0, activitiesInPeriod: 0 },
    },
  ])
  const text = JSON.stringify(data)
  assert.doesNotMatch(text, UUID, 'no internal identifiers')
  assert.doesNotMatch(text, /score|rank|productivity/i)
  assert.equal(text.includes('h-outsider'), false, 'staff outside the scoped organizations are not listed')

  assert.equal((await staffGet(salesA, `staff?${MARCH}`)).status, 403)
  assert.equal((await staffGet(agentA, `staff?${MARCH}`)).status, 403)
  assert.equal((await staffGet(viewerA, `staff?${MARCH}`)).status, 403)
  assert.equal((await staffGet(managerOps, `staff?${MARCH}&organizationId=unassigned`)).status, 400)
  assert.equal((await staffGet(managerOps, `staff?${MARCH}&organizationId=${beta.id}`)).status, 400, 'Alpha -> Beta')
  assert.equal((await api(clientA.cookie, 'GET', `/staff/analytics/staff?${MARCH}`)).status, 401, 'client -> staff')
  const betaStaff = dataOf(await staffGet(managerB, `staff?${MARCH}`)).members
  assert.deepEqual(
    betaStaff.map((row: Body) => row.name),
    ['h-manager-b@example.com', 'h-outsider@example.com'],
    'Beta lists only Beta members, and agentOps is absent even though a Beta ticket is assigned to them',
  )
})

// ---------------------------------------------------------------------------------------------
// PDF writer
// ---------------------------------------------------------------------------------------------

function assertWellFormedPdf(buffer: Buffer) {
  const text = buffer.toString('latin1')
  assert.ok(text.startsWith('%PDF-1.4\n'))
  assert.ok(text.endsWith('%%EOF\n'))
  const nonAscii = [...text].some((char) => {
    const code = char.charCodeAt(0)
    return code !== 10 && (code < 32 || code > 126)
  })
  assert.equal(nonAscii, false, 'the file is plain ASCII')
  const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)?.[1])
  assert.equal(text.slice(startxref, startxref + 5), 'xref\n')
  const lines = text.slice(startxref).split('\n')
  const count = Number(lines[1].split(' ')[1])
  lines.slice(3, 3 + count - 1).forEach((entry, index) => {
    const offset = Number(entry.slice(0, 10))
    assert.ok(text.startsWith(`${index + 1} 0 obj\n`, offset), `object ${index + 1} offset`)
  })
  for (const match of text.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
    const start = (match.index ?? 0) + match[0].length
    assert.equal(text.slice(start + Number(match[1]), start + Number(match[1]) + 10), '\nendstream', 'stream length')
  }
  return text
}

test('PDF: well-formed, escaped, WinAnsi-encoded, paginated, and formatted from the DTO without floats', () => {
  assert.deepEqual(winAnsi('A(é)—€日'), [65, 40, 0xe9, 41, 0x97, 0x80, 63])
  assert.equal(pdfString(winAnsi('a(b)c\\d')), '(a\\(b\\)c\\\\d)')
  assert.equal(pdfString([0xe9]), '(\\351)')
  assert.equal(formatCell(1234567, 'count'), '1,234,567')
  assert.equal(formatCell('1234567.80', 'money', 'USD'), 'USD 1,234,567.80')
  assert.equal(formatCell('99999999999999.99', 'money', 'EUR'), 'EUR 99,999,999,999,999.99', 'no float rounding')
  assert.equal(formatCell('12.3', 'money', 'USD'), '—', 'malformed money is not guessed')
  assert.equal(formatCell(93_780, 'seconds'), '1 d 2 h 3 min')
  assert.equal(formatCell(null, 'count'), '—')

  const columns = [
    { key: 'organization', label: 'Organization', type: 'text' as const },
    { key: 'open', label: 'Open tickets now in this organization', type: 'count' as const },
  ]
  const small = assertWellFormedPdf(
    renderReportPdf({
      title: 'Support (report)',
      lines: ['Period: 2025-03-01 to 2025-03-31 (UTC)'],
      columns,
      rows: [{ organization: 'Acme (UK) \\ Ltd — Ünïcödé 日本', open: 3 }],
      truncated: false,
    }),
  )
  assert.ok(small.includes('(Acme \\(UK\\) \\\\ Ltd \\227 \\334n\\357c\\366d\\351 ??) Tj'))
  assert.ok(small.includes('/Title (Support \\(report\\))'))
  assert.ok(small.includes('/Count 1'))
  assert.ok(small.includes('(Page 1 of 1) Tj'))

  const many = assertWellFormedPdf(
    renderReportPdf({
      title: 'Big',
      lines: [],
      columns,
      rows: Array.from({ length: 120 }, (_, index) => ({ organization: `Org ${index}`, open: index })),
      truncated: true,
    }),
  )
  const pages = Number(/\/Count (\d+)/.exec(many)?.[1])
  assert.ok(pages >= 3, String(pages))
  assert.equal((many.match(/\(Organization\) Tj/g) ?? []).length, pages, 'the header repeats on every page')
  assert.ok(many.includes(`(Page ${pages} of ${pages}) Tj`))
  assert.ok(many.includes('(Only the first 120 rows are included. Narrow the scope to see the rest.) Tj'))
  assert.ok(many.includes('(Org 119) Tj'))

  const empty = assertWellFormedPdf(renderReportPdf({ title: 'Empty', lines: [], columns: [], rows: [], truncated: false }))
  assert.ok(empty.includes('(No rows for this report in the selected scope.) Tj'))
})

test('PDF export: same permission, scope, audit, and safe filename as CSV', async () => {
  const response = await binary(ctx.app, { path: `/api/v1/staff/analytics/reports/support/export.pdf?${MARCH}&organizationId=${slaOrg.id}`, cookie: managerA.cookie })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'application/pdf')
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="sst-support-report-2025-03-01-to-2025-03-31.pdf"')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const text = assertWellFormedPdf(response.body)
  assert.ok(text.includes('(Support report) Tj'))
  assert.ok(text.includes('(SLA Org) Tj'))
  assert.doesNotMatch(text, UUID)
  const audit = await q<{ metadata: Body; organization_id: string }>(
    `SELECT metadata, organization_id FROM security_audit_events WHERE action = 'ANALYTICS_REPORT_EXPORTED' ORDER BY occurred_at DESC, id DESC LIMIT 1`,
  )
  assert.equal(audit.rows[0].organization_id, slaOrg.id)
  assert.equal(audit.rows[0].metadata.format, 'pdf')

  const forbidden = await binary(ctx.app, { path: `/api/v1/staff/analytics/reports/crm/export.pdf?${MARCH}`, cookie: agentA.cookie })
  assert.equal(forbidden.status, 403)
  const forged = await binary(ctx.app, { path: `/api/v1/staff/analytics/reports/support/export.pdf?${MARCH}&organizationId=${beta.id}`, cookie: managerA.cookie })
  assert.equal(forged.status, 400, 'PDF A -> B')
  const client = await binary(ctx.app, { path: `/api/v1/staff/analytics/reports/support/export.pdf?${MARCH}`, cookie: clientA.cookie })
  assert.equal(client.status, 401)
  const json = await api(managerA.cookie, 'GET', `/staff/analytics/reports/support?${MARCH}`)
  assert.equal((json.body.meta as Body).schemaVersion, 1)
})

// ---------------------------------------------------------------------------------------------
// Saved reports
// ---------------------------------------------------------------------------------------------

const saveReport = (actor: Actor, body: Body) => api(actor.cookie, 'POST', '/staff/analytics/saved-reports', body)

test('saved reports: structured configuration only, validated like a report request, private to the owner', async () => {
  const created = await saveReport(managerA, { name: 'Alpha CRM monthly', reportKey: 'crm', preset: 'LAST_30_DAYS', organizationId: alpha.id })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  const view = dataOf(created)
  assert.deepEqual(
    { ...view, id: undefined, createdAt: undefined, updatedAt: undefined },
    {
      id: undefined,
      name: 'Alpha CRM monthly',
      reportKey: 'crm',
      range: { preset: 'LAST_30_DAYS', from: null, to: null },
      scope: { kind: 'ORGANIZATION', organizationId: alpha.id, organization: { name: 'Alpha Hardening', slug: 'alpha-hardening' } },
      readable: true,
      schedule: null,
      createdAt: undefined,
      updatedAt: undefined,
    },
  )
  const custom = await saveReport(managerA, { name: 'March support', reportKey: 'support', preset: 'CUSTOM', from: '2025-03-01', to: '2025-03-31' })
  assert.equal(custom.status, 201)
  assert.deepEqual(dataOf(custom).range, { preset: 'CUSTOM', from: '2025-03-01', to: '2025-03-31' })
  assert.deepEqual(dataOf(custom).scope, { kind: 'ALL', organizationId: null, organization: null })

  for (const [body, status] of [
    [{ name: 'Alpha CRM monthly', reportKey: 'crm', preset: 'LAST_7_DAYS' }, 400],
    [{ name: 'Beta', reportKey: 'crm', preset: 'LAST_7_DAYS', organizationId: beta.id }, 400],
    [{ name: 'Future', reportKey: 'crm', preset: 'CUSTOM', from: '2025-03-01', to: '2999-01-01' }, 400],
    [{ name: 'Too long', reportKey: 'crm', preset: 'CUSTOM', from: '2023-01-01', to: '2025-01-01' }, 400],
    [{ name: 'Stray dates', reportKey: 'crm', preset: 'LAST_7_DAYS', from: '2025-03-01' }, 400],
    [{ name: 'SQL', reportKey: 'crm', preset: 'LAST_7_DAYS', sql: 'SELECT * FROM staff_users' }, 400],
    [{ name: 'Filters', reportKey: 'crm', preset: 'LAST_7_DAYS', filters: { status: 'WON' } }, 400],
    [{ name: 'Unknown', reportKey: 'payroll', preset: 'LAST_7_DAYS' }, 400],
    [{ name: '   ', reportKey: 'crm', preset: 'LAST_7_DAYS' }, 400],
  ] as const) {
    assert.equal((await saveReport(managerA, body)).status, status, JSON.stringify(body))
  }
  assert.equal((await saveReport(agentA, { name: 'CRM', reportKey: 'crm', preset: 'LAST_7_DAYS' })).status, 403, 'report permission')
  assert.equal((await saveReport(agentA, { name: 'Orgs', reportKey: 'organizations', preset: 'LAST_7_DAYS' })).status, 201)
  assert.equal((await saveReport(viewerA, { name: 'Orgs', reportKey: 'organizations', preset: 'LAST_7_DAYS' })).status, 403, 'no analytics')
  assert.equal((await saveReport(clientA, { name: 'Orgs', reportKey: 'organizations', preset: 'LAST_7_DAYS' })).status, 401)

  const mine = dataOf(await api(managerA.cookie, 'GET', '/staff/analytics/saved-reports')) as unknown as Body[]
  assert.deepEqual(mine.map((row) => row.name), ['Alpha CRM monthly', 'March support'])
  const theirs = dataOf(await api(managerB.cookie, 'GET', '/staff/analytics/saved-reports')) as unknown as Body[]
  assert.deepEqual(theirs, [], 'saved report A -> B')
  assert.equal((await api(managerB.cookie, 'DELETE', `/staff/analytics/saved-reports/${view.id}`)).status, 404)
  assert.equal((await api(managerB.cookie, 'GET', `/staff/analytics/saved-reports/${view.id}/runs`)).status, 404)
  assert.equal((await api(managerB.cookie, 'PUT', `/staff/analytics/saved-reports/${view.id}/schedule`, { frequency: 'DAILY', enabled: true })).status, 404)
  assert.equal((await api(managerA.cookie, 'DELETE', '/staff/analytics/saved-reports/not-a-uuid')).status, 404)
  assert.equal((await api(managerA.cookie, 'DELETE', `/staff/analytics/saved-reports/${dataOf(custom).id}`)).status, 204)
  assert.equal((await api(managerA.cookie, 'DELETE', `/staff/analytics/saved-reports/${dataOf(custom).id}`)).status, 404)
})

test('saved reports: at most 50 per owner', async () => {
  const owner = await staff('h-many@example.com', 'MANAGER', [alpha.id])
  for (let index = 0; index < 50; index += 1) {
    await q(
      `INSERT INTO analytics_saved_reports (owner_staff_user_id, name, report_key, range_preset, scope_kind) VALUES ($1, $2, 'crm', 'LAST_7_DAYS', 'ALL')`,
      [owner.id, `Report ${index}`],
    )
  }
  const refused = await saveReport(owner, { name: 'One too many', reportKey: 'crm', preset: 'LAST_7_DAYS' })
  assert.equal(refused.status, 400)
})

// ---------------------------------------------------------------------------------------------
// Scheduled reports
// ---------------------------------------------------------------------------------------------

test('schedule slots are local midnights: next is strictly after now; latest is at or before', () => {
  assert.equal(nextSlotAfter('WEEKLY', at('2025-03-05T12:00:00Z'), 'UTC').toISOString(), '2025-03-10T00:00:00.000Z')
  assert.equal(latestSlotAtOrBefore('WEEKLY', at('2025-03-05T12:00:00Z'), 'UTC').toISOString(), '2025-03-03T00:00:00.000Z')
  assert.equal(nextSlotAfter('DAILY', at('2025-03-06T00:00:00Z'), 'UTC').toISOString(), '2025-03-07T00:00:00.000Z')
  assert.equal(nextSlotAfter('MONTHLY', at('2025-12-15T00:00:00Z'), 'UTC').toISOString(), '2026-01-01T00:00:00.000Z')
  assert.equal(latestSlotAtOrBefore('MONTHLY', at('2025-12-15T00:00:00Z'), 'UTC').toISOString(), '2025-12-01T00:00:00.000Z')
  assert.equal(nextSlotAfter('DAILY', at('2025-03-05T20:00:00Z'), 'Asia/Dhaka').toISOString(), '2025-03-06T18:00:00.000Z')
  assert.equal(latestSlotAtOrBefore('DAILY', at('2025-03-05T20:00:00Z'), 'Asia/Dhaka').toISOString(), '2025-03-05T18:00:00.000Z')
  assert.equal(nextSlotAfter('DAILY', at('2025-03-08T12:00:00Z'), 'America/New_York').toISOString(), '2025-03-09T05:00:00.000Z')
  assert.equal(nextSlotAfter('DAILY', at('2025-03-09T12:00:00Z'), 'America/New_York').toISOString(), '2025-03-10T04:00:00.000Z', 'DST')
})

async function scheduled(owner: Actor, name: string, body: Body, frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' = 'WEEKLY') {
  const created = await saveReport(owner, { name, ...body })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  const id = dataOf(created).id as string
  const saved = await api(owner.cookie, 'PUT', `/staff/analytics/saved-reports/${id}/schedule`, { frequency, enabled: true })
  assert.equal(saved.status, 200, JSON.stringify(saved.body))
  const scheduleId = (await q<{ id: string }>('SELECT id FROM analytics_report_schedules WHERE saved_report_id = $1', [id])).rows[0].id
  return { id, scheduleId, view: dataOf(saved) }
}
const runsOf = (scheduleId: string) =>
  q<{ id: string; status: string; reason: string | null; scheduled_for: Date; range_from: string | null; range_to: string | null; report: Body | null }>(
    `SELECT id, status, reason, scheduled_for, to_char(range_from, 'YYYY-MM-DD') AS range_from, to_char(range_to, 'YYYY-MM-DD') AS range_to, report
     FROM analytics_report_runs WHERE schedule_id = $1 ORDER BY generated_at, id`,
    [scheduleId],
  ).then((result) => result.rows)
const outcomeFor = (outcomes: Awaited<ReturnType<typeof runDueSchedules>>, scheduleId: string) =>
  outcomes.filter((outcome) => outcome.scheduleId === scheduleId)

test('schedules: rolling presets only, audited, owner-scoped, capped at 10', async () => {
  const custom = await saveReport(managerA, { name: 'Fixed', reportKey: 'crm', preset: 'CUSTOM', from: '2025-03-01', to: '2025-03-31' })
  const refused = await api(managerA.cookie, 'PUT', `/staff/analytics/saved-reports/${dataOf(custom).id}/schedule`, { frequency: 'DAILY', enabled: true })
  assert.equal(refused.status, 400)
  const before = await auditCount('ANALYTICS_REPORT_SCHEDULE_UPDATED')
  const { id, view } = await scheduled(managerA, 'Weekly alpha', { reportKey: 'crm', preset: 'LAST_30_DAYS', organizationId: alpha.id })
  assert.equal(await auditCount('ANALYTICS_REPORT_SCHEDULE_UPDATED'), before + 1)
  assert.equal(view.schedule.frequency, 'WEEKLY')
  assert.equal(view.schedule.nextRunAt, nextSlotAfter('WEEKLY', new Date(), 'UTC').toISOString())
  assert.equal((await api(managerA.cookie, 'PUT', `/staff/analytics/saved-reports/${id}/schedule`, { frequency: 'HOURLY', enabled: true })).status, 400)
  assert.equal((await api(managerB.cookie, 'DELETE', `/staff/analytics/saved-reports/${id}/schedule`)).status, 404, 'schedule A -> B')
  const deletedBefore = await auditCount('ANALYTICS_REPORT_SCHEDULE_DELETED')
  assert.equal((await api(managerA.cookie, 'DELETE', `/staff/analytics/saved-reports/${id}/schedule`)).status, 204)
  assert.equal(await auditCount('ANALYTICS_REPORT_SCHEDULE_DELETED'), deletedBefore + 1)
  assert.equal((await api(managerA.cookie, 'DELETE', `/staff/analytics/saved-reports/${id}/schedule`)).status, 404)

  const owner = await staff('h-scheduler@example.com', 'MANAGER', [alpha.id])
  for (let index = 0; index < 10; index += 1) await scheduled(owner, `S${index}`, { reportKey: 'organizations', preset: 'LAST_7_DAYS' })
  const eleventh = await saveReport(owner, { name: 'S10', reportKey: 'organizations', preset: 'LAST_7_DAYS' })
  const capped = await api(owner.cookie, 'PUT', `/staff/analytics/saved-reports/${dataOf(eleventh).id}/schedule`, { frequency: 'DAILY', enabled: true })
  assert.equal(capped.status, 400)
  await q('UPDATE analytics_report_schedules SET enabled = false WHERE owner_staff_user_id = $1', [owner.id])
})

test('runner: generates due runs once, stores the report DTO, advances the slot, and never back-fills', async () => {
  const owner = await staff('h-runner@example.com', 'MANAGER', [alpha.id])
  const { id, scheduleId, view } = await scheduled(owner, 'Runner CRM', { reportKey: 'crm', preset: 'LAST_30_DAYS', organizationId: alpha.id })
  const slot = new Date(view.schedule.nextRunAt)
  const now = new Date(slot.getTime() + 60_000)

  assert.deepEqual(outcomeFor(await runDueSchedules(ctx.pool, { now: new Date(slot.getTime() - 1) }), scheduleId), [], 'not due yet')
  assert.deepEqual(outcomeFor(await runDueSchedules(ctx.pool, { now }), scheduleId), [{ scheduleId, status: 'SUCCEEDED', reason: null }])
  assert.deepEqual(outcomeFor(await runDueSchedules(ctx.pool, { now }), scheduleId), [], 'a slot runs once')
  const runs = await runsOf(scheduleId)
  assert.equal(runs.length, 1)
  assert.equal(runs[0].scheduled_for.toISOString(), slot.toISOString())
  const lastDay = new Date(slot.getTime() - 86_400_000).toISOString().slice(0, 10)
  assert.equal(runs[0].range_to, lastDay, 'a run covers the days completed before its slot')
  assert.equal(runs[0].range_from, new Date(slot.getTime() - 30 * 86_400_000).toISOString().slice(0, 10))
  const report = runs[0].report as Body & Record<string, any>
  assert.equal(report.key, 'crm')
  assert.deepEqual(report.scope, { kind: 'ORGANIZATION', organization: { name: 'Alpha Hardening', slug: 'alpha-hardening' } })
  assert.doesNotMatch(JSON.stringify(report), UUID)
  const next = (await q<{ next_run_at: Date }>('SELECT next_run_at FROM analytics_report_schedules WHERE id = $1', [scheduleId])).rows[0]
  assert.equal(next.next_run_at.toISOString(), new Date(slot.getTime() + 7 * 86_400_000).toISOString())

  const list = await api(owner.cookie, 'GET', `/staff/analytics/saved-reports/${id}/runs`)
  assert.equal(list.status, 200)
  const [runView] = dataOf(list) as unknown as Array<Body & Record<string, any>>
  assert.deepEqual({ status: runView.status, reason: runView.reason, rowCount: runView.rowCount }, { status: 'SUCCEEDED', reason: null, rowCount: 1 })

  const csv = await binary(ctx.app, { path: `/api/v1/staff/analytics/report-runs/${runView.id}/export.csv`, cookie: owner.cookie })
  assert.equal(csv.status, 200)
  assert.equal(csv.text, toCsv(report.columns, report.rows), 'the download is the stored DTO')
  assert.match(csv.headers.get('content-disposition') ?? '', /^attachment; filename="sst-crm-report-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv"$/)
  const pdf = await binary(ctx.app, { path: `/api/v1/staff/analytics/report-runs/${runView.id}/export.pdf`, cookie: owner.cookie })
  assert.equal(pdf.status, 200)
  assertWellFormedPdf(pdf.body)
  const audit = await q<{ metadata: Body }>(
    `SELECT metadata FROM security_audit_events WHERE action = 'ANALYTICS_REPORT_EXPORTED' AND resource_id = $1 ORDER BY occurred_at`,
    [runView.id],
  )
  assert.deepEqual(audit.rows.map((row) => [row.metadata.source, row.metadata.format]), [['SCHEDULED_RUN', 'csv'], ['SCHEDULED_RUN', 'pdf']])
  assert.equal((await binary(ctx.app, { path: `/api/v1/staff/analytics/report-runs/${runView.id}/export.csv`, cookie: managerB.cookie })).status, 404, 'run A -> B')
  assert.equal((await binary(ctx.app, { path: `/api/v1/staff/analytics/report-runs/${runView.id}/export.csv`, cookie: managerA.cookie })).status, 404, 'staff A -> staff A2')
  assert.equal((await binary(ctx.app, { path: `/api/v1/staff/analytics/report-runs/${runView.id}/export.csv`, cookie: clientA.cookie })).status, 401)

  // A schedule moved back onto a slot that already ran produces no second run and no outcome.
  await q(`UPDATE analytics_report_schedules SET next_run_at = $2 WHERE id = $1`, [scheduleId, slot])
  assert.deepEqual(outcomeFor(await runDueSchedules(ctx.pool, { now }), scheduleId), [], 'an existing slot is not reported again')
  assert.equal((await runsOf(scheduleId)).length, 1)

  // Missed slots: after three weeks without a runner, one run covers the latest slot; the next is in the future.
  const late = new Date(slot.getTime() + 24 * 86_400_000)
  assert.equal(outcomeFor(await runDueSchedules(ctx.pool, { now: late }), scheduleId).length, 1)
  const afterMiss = await runsOf(scheduleId)
  assert.equal(afterMiss.length, 2)
  assert.equal(afterMiss[1].scheduled_for.toISOString(), latestSlotAtOrBefore('WEEKLY', late, 'UTC').toISOString())
  assert.equal(afterMiss[1].scheduled_for.toISOString(), new Date(slot.getTime() + 21 * 86_400_000).toISOString())
  const upcoming = (await q<{ next_run_at: Date }>('SELECT next_run_at FROM analytics_report_schedules WHERE id = $1', [scheduleId])).rows[0]
  assert.ok(upcoming.next_run_at.getTime() > late.getTime())
})

test('runner: concurrent runners produce one run per slot, and only the last 12 runs are kept', async () => {
  const owner = await staff('h-concurrent@example.com', 'MANAGER', [alpha.id])
  const { scheduleId, view } = await scheduled(owner, 'Daily orgs', { reportKey: 'organizations', preset: 'LAST_7_DAYS' }, 'DAILY')
  const first = new Date(new Date(view.schedule.nextRunAt).getTime() + 60_000)
  const [a, b] = await Promise.all([runDueSchedules(ctx.pool, { now: first }), runDueSchedules(ctx.pool, { now: first })])
  assert.equal(outcomeFor(a, scheduleId).length + outcomeFor(b, scheduleId).length, 1)
  for (let day = 1; day <= 13; day += 1) {
    await runDueSchedules(ctx.pool, { now: new Date(first.getTime() + day * 86_400_000) })
  }
  const runs = await runsOf(scheduleId)
  assert.equal(runs.length, 12)
  assert.equal(new Set(runs.map((run) => run.scheduled_for.toISOString())).size, 12)
})

test('runner re-authorizes the owner: revoked access skips the run and hides stored runs', async () => {
  const lostOrg = await staff('h-lost-org@example.com', 'MANAGER', [alpha.id])
  const disabled = await staff('h-disabled-owner@example.com', 'MANAGER', [alpha.id])
  const demoted = await staff('h-demoted@example.com', 'MANAGER', [alpha.id])
  const a = await scheduled(lostOrg, 'Lost org', { reportKey: 'crm', preset: 'LAST_7_DAYS', organizationId: alpha.id }, 'DAILY')
  const b = await scheduled(disabled, 'Disabled owner', { reportKey: 'crm', preset: 'LAST_7_DAYS' }, 'DAILY')
  const c = await scheduled(demoted, 'Demoted', { reportKey: 'crm', preset: 'LAST_7_DAYS' }, 'DAILY')
  const now = new Date(new Date(a.view.schedule.nextRunAt).getTime() + 60_000)
  const first = await runDueSchedules(ctx.pool, { now })
  for (const schedule of [a, b, c]) assert.equal(outcomeFor(first, schedule.scheduleId)[0]?.status, 'SUCCEEDED')
  const runId = (await runsOf(a.scheduleId))[0].id
  const demotedRunId = (await runsOf(c.scheduleId))[0].id

  assert.equal((await api(ctx.cookie, 'DELETE', `/staff/users/${lostOrg.id}/organizations/${alpha.id}`)).status, 204)
  await setStaffUserStatus(ctx.pool, disabled.id, 'DISABLED')
  await q(`UPDATE staff_user_roles SET role_id = (SELECT id FROM roles WHERE key = 'STAFF') WHERE staff_user_id = $1`, [demoted.id])

  const second = await runDueSchedules(ctx.pool, { now: new Date(now.getTime() + 86_400_000) })
  assert.deepEqual(outcomeFor(second, a.scheduleId), [{ scheduleId: a.scheduleId, status: 'SKIPPED', reason: 'ORGANIZATION_UNAVAILABLE' }])
  assert.deepEqual(outcomeFor(second, b.scheduleId), [{ scheduleId: b.scheduleId, status: 'SKIPPED', reason: 'OWNER_DISABLED' }])
  assert.deepEqual(outcomeFor(second, c.scheduleId), [{ scheduleId: c.scheduleId, status: 'SKIPPED', reason: 'PERMISSION_REVOKED' }])
  assert.equal((await runsOf(a.scheduleId))[1].report, null, 'a skipped run stores no figures')

  assert.equal((await binary(ctx.app, { path: `/api/v1/staff/analytics/report-runs/${runId}/export.csv`, cookie: lostOrg.cookie })).status, 404)
  assert.deepEqual(dataOf(await api(lostOrg.cookie, 'GET', '/staff/analytics/saved-reports')), [], 'reports for a lost organization are hidden')
  assert.equal((await api(disabled.cookie, 'GET', '/staff/analytics/saved-reports')).status, 401, 'disabled user')
  assert.equal((await binary(ctx.app, { path: `/api/v1/staff/analytics/report-runs/${demotedRunId}/export.csv`, cookie: demoted.cookie })).status, 403)
})

// ---------------------------------------------------------------------------------------------
// QA fixture cleanup
// ---------------------------------------------------------------------------------------------

test('QA cleanup refuses production, remote databases, and unknown arguments; dry run is the default', () => {
  const local = 'postgres://sst:sst@127.0.0.1:5433/sst_crm'
  assert.throws(() => cleanupMode({ NODE_ENV: 'production', DATABASE_URL: local }, ['--confirm']), CleanupRefused)
  assert.throws(() => cleanupMode({ NODE_ENV: 'development', DATABASE_URL: 'postgres://u:p@db.example.com:5432/app' }, []), /loopback/)
  assert.throws(() => cleanupMode({ NODE_ENV: 'development', DATABASE_URL: 'not a url' }, []), CleanupRefused)
  assert.throws(() => cleanupMode({ NODE_ENV: 'development', DATABASE_URL: local }, ['--yes']), /Unknown argument/)
  assert.equal(cleanupMode({ NODE_ENV: 'development', DATABASE_URL: local }, []), 'dry-run')
  assert.equal(cleanupMode({ NODE_ENV: 'test', DATABASE_URL: 'postgres://u:p@localhost/x' }, ['--confirm']), 'confirm')
  assert.equal(cleanupMode({ NODE_ENV: 'development', DATABASE_URL: 'postgres://u:p@[::1]:5433/x' }, ['--dry-run']), 'dry-run')
})

test('QA cleanup removes only exact fixture identities, their tickets, and empty fixture organizations', async () => {
  const mk = (email: string) => createStaffWithRole(ctx.pool, env, { email, password: TEST_STAFF_PASSWORD, displayName: email, role: 'STAFF' })
  const fixtureStaff = await mk('p14-cleanup-staff@example.test')
  await mk('p13-cleanup-manager@example.test')
  for (const email of ['keep-me@example.test', 'p14-evil@example.test.attacker.io', 'xp14-lookalike@example.test', 'qa-staff@example.com']) await mk(email)
  await q('INSERT INTO staff_user_organizations (staff_user_id, organization_id) VALUES ($1, $2)', [fixtureStaff.id, alpha.id])
  const fixtureClient = await createClientWithMembership(ctx.pool, env, {
    email: 'p14-cleanup-client@example.test',
    password: TEST_CLIENT_PASSWORD,
    name: 'Fixture Client',
    organizationId: alpha.id,
    role: 'CLIENT_MEMBER',
  })
  await createClientWithMembership(ctx.pool, env, {
    email: 'keep-client@example.test',
    password: TEST_CLIENT_PASSWORD,
    name: 'Keep',
    organizationId: alpha.id,
    role: 'CLIENT_MEMBER',
  })
  const fixtureTicket = await ticket({ org: alpha.id, status: 'NEW', creator: 'CLIENT', clientId: fixtureClient.id, createdAt: '2025-03-20T10:00:00Z' })
  await staffMessage(fixtureTicket, managerA.id, '2025-03-20T11:00:00Z')
  const keptTicket = await ticket({ org: alpha.id, status: 'NEW', creator: 'STAFF', createdAt: '2025-03-20T10:00:00Z' })
  const emptyOrg = await createOrg('P14 Empty', 'p14-empty-zeta')
  const busyOrg = await createOrg('P14 Busy', 'p14-busy-eta')
  await lead(busyOrg.id, 'NEW', '2025-03-01T00:00:00Z')
  await createOrg('Keep Org', 'keep-org')
  const audits = async () => Number((await q<{ c: string }>('SELECT count(*)::text AS c FROM security_audit_events')).rows[0].c)

  const plan = await planCleanup(ctx.pool)
  assert.deepEqual(plan, {
    staffUsers: ['p13-cleanup-manager@example.test', 'p14-cleanup-staff@example.test'],
    clientUsers: ['p14-cleanup-client@example.test'],
    tickets: 1,
    ticketMessages: 1,
    ticketNotifications: 0,
    organizations: ['p14-empty-zeta'],
    keptOrganizations: [{ slug: 'p14-busy-eta', referencedBy: ['leads'] }],
  })
  assert.equal((await q(`SELECT 1 FROM staff_users WHERE email = 'p14-cleanup-staff@example.test'`)).rows.length, 1, 'a dry run deletes nothing')

  // An unexpected blocking reference aborts the whole run: nothing is deleted.
  await q('CREATE TABLE p141_guard (staff_user_id UUID REFERENCES staff_users (id) ON DELETE RESTRICT)')
  await q('INSERT INTO p141_guard VALUES ($1)', [fixtureStaff.id])
  const auditsBefore = await audits()
  try {
    await assert.rejects(() => executeCleanup(ctx.pool))
    assert.equal((await q(`SELECT 1 FROM support_tickets WHERE id = $1`, [fixtureTicket])).rows.length, 1, 'rolled back')
    assert.equal((await q(`SELECT 1 FROM client_users WHERE id = $1`, [fixtureClient.id])).rows.length, 1)
  } finally {
    await q('DROP TABLE p141_guard')
  }

  const done = await executeCleanup(ctx.pool)
  assert.deepEqual(done, plan)
  const emails = (await q<{ email: string }>('SELECT email FROM staff_users ORDER BY email')).rows.map((row) => row.email)
  assert.equal(emails.some((email) => /^p1[34]-/.test(email) && email.endsWith('@example.test')), false)
  for (const kept of ['keep-me@example.test', 'p14-evil@example.test.attacker.io', 'xp14-lookalike@example.test', 'qa-staff@example.com', 'h-manager-a@example.com']) {
    assert.ok(emails.includes(kept), kept)
  }
  assert.equal((await q(`SELECT 1 FROM client_users WHERE email = 'keep-client@example.test'`)).rows.length, 1)
  assert.equal((await q('SELECT 1 FROM support_tickets WHERE id = $1', [fixtureTicket])).rows.length, 0)
  assert.equal((await q('SELECT 1 FROM support_tickets WHERE id = $1', [keptTicket])).rows.length, 1)
  assert.equal((await q('SELECT 1 FROM organizations WHERE id = $1', [emptyOrg.id])).rows.length, 0)
  assert.equal((await q('SELECT 1 FROM organizations WHERE id = $1', [busyOrg.id])).rows.length, 1)
  assert.equal(await audits(), auditsBefore, 'audit history is never deleted')
  assert.deepEqual(await planCleanup(ctx.pool), {
    staffUsers: [],
    clientUsers: [],
    tickets: 0,
    ticketMessages: 0,
    ticketNotifications: 0,
    organizations: [],
    keptOrganizations: [{ slug: 'p14-busy-eta', referencedBy: ['leads'] }],
  })
})

// ---------------------------------------------------------------------------------------------
// Security matrix
// ---------------------------------------------------------------------------------------------

test('security: identity domains, forged and disabled organizations, missing permissions, and no shared cache', async () => {
  // Staff -> client and client -> staff.
  assert.equal((await api(managerA.cookie, 'GET', `/client/analytics/summary?${MARCH}`)).status, 401)
  for (const path of ['staff', 'saved-reports', `reports/crm?${MARCH}`]) {
    assert.equal((await api(clientA.cookie, 'GET', `/staff/analytics/${path}`)).status, 401, path)
  }
  assert.equal((await api(clientA.cookie, 'PUT', '/staff/support/sla-policy', policyBody)).status, 401)

  // Alpha -> Beta: a forged organization is refused everywhere; no organization means the authorized scope.
  for (const path of ['dashboard', 'crm', 'support', 'staff', 'reports/support']) {
    assert.equal((await staffGet(managerA, `${path}?${MARCH}&organizationId=${beta.id}`)).status, 400, path)
  }
  const scoped = dataOf(await staffGet(managerA, `support?${MARCH}`))
  assert.equal(scoped.byOrganization.some((row: Body) => row.slug === 'beta-hardening'), false)

  // No shared cache: the same query string returns each caller's own figures, and responses are not cacheable.
  const alphaView = await staffGet(managerA, `dashboard?${MARCH}`)
  const betaView = await staffGet(managerB, `dashboard?${MARCH}`)
  assert.notDeepEqual(dataOf(alphaView).support, dataOf(betaView).support)
  assert.equal(alphaView.headers.get('cache-control'), 'no-store')
  assert.equal(betaView.headers.get('cache-control'), 'no-store')

  // Disabled organization: its id is no longer in scope.
  const gone = await createOrg('Gone Org', 'gone-org')
  const goneManager = await staff('h-gone@example.com', 'MANAGER', [gone.id])
  assert.equal((await staffGet(goneManager, `staff?${MARCH}&organizationId=${gone.id}`)).status, 200)
  await q(`UPDATE organizations SET status = 'DISABLED' WHERE id = $1`, [gone.id])
  assert.equal((await staffGet(goneManager, `staff?${MARCH}&organizationId=${gone.id}`)).status, 400)
  assert.equal((await api(goneManager.cookie, 'GET', `/staff/support/sla-policy?organizationId=${gone.id}`)).status, 400)
  assert.deepEqual(dataOf(await staffGet(goneManager, `staff?${MARCH}`)).members, [])

  // No permission.
  assert.equal((await staffGet(viewerA, `dashboard?${MARCH}`)).status, 403)
  assert.equal((await api(viewerA.cookie, 'GET', '/staff/analytics/saved-reports')).status, 403)
  assert.equal((await staffGet(salesA, `support?${MARCH}`)).status, 403)
  assert.equal((await api(managerA.cookie, 'GET', '/staff/support/sla-policy')).status, 400, 'organization is required')
})
