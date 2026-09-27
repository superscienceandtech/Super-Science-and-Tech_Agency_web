import { z } from 'zod'
import { recordStaffAudit, type StaffActor } from '../audit/staffAudit.ts'
import type { Pool, PoolClient } from '../db/pool.ts'
import { withTransaction } from '../db/transaction.ts'
import { calendarProblem, type BusinessCalendar, type WorkingInterval } from '../time/businessHours.ts'
import { assertSupportedTimezone } from '../time/validateTimezone.ts'
import { validationError } from '../validation/errors.ts'

type Db = Pool | PoolClient

/**
 * One SLA policy per organization: a first-response and a resolution target in business minutes, measured on the
 * policy's own weekly calendar, timezone, and holidays. No schedule is assumed for any organization.
 */
export const MAX_TARGET_MINUTES = 525_600

export const slaPolicyQuerySchema = z.object({ organizationId: z.uuid() }).strict()

export const slaPolicyInputSchema = z
  .object({
    organizationId: z.uuid(),
    enabled: z.boolean(),
    timezone: z.string().max(64),
    workingHours: z
      .array(z.object({ day: z.number().int().min(1).max(7), start: z.string().max(5), end: z.string().max(5) }).strict())
      .min(1)
      .max(28),
    holidays: z.array(z.string().max(10)).max(366),
    firstResponseMinutes: z.number().int().min(1).max(MAX_TARGET_MINUTES),
    resolutionMinutes: z.number().int().min(1).max(MAX_TARGET_MINUTES),
  })
  .strict()

export type SlaPolicyInput = z.infer<typeof slaPolicyInputSchema>

export type SlaPolicy = {
  organizationId: string
  enabled: boolean
  timezone: string
  workingHours: WorkingInterval[]
  holidays: string[]
  firstResponseMinutes: number
  resolutionMinutes: number
  /** Tickets created before this instant are never evaluated against the policy. */
  effectiveFrom: string
  updatedAt: string
}

/** What staff see. The organization is named; internal ids and the editor's identity are not included. */
export type SlaPolicyView = Omit<SlaPolicy, 'organizationId'>

type PolicyRow = {
  organization_id: string
  enabled: boolean
  timezone: string
  working_hours: WorkingInterval[]
  holidays: string[]
  first_response_minutes: number
  resolution_minutes: number
  effective_from: Date
  updated_at: Date
}

const POLICY_SELECT = `SELECT organization_id, enabled, timezone, working_hours,
  ARRAY(SELECT to_char(d, 'YYYY-MM-DD') FROM unnest(holidays) AS d ORDER BY d) AS holidays,
  first_response_minutes, resolution_minutes, effective_from, updated_at
  FROM support_sla_policies`

function mapPolicy(row: PolicyRow): SlaPolicy {
  return {
    organizationId: row.organization_id,
    enabled: row.enabled,
    timezone: row.timezone,
    workingHours: row.working_hours.map((interval) => ({ day: interval.day, start: interval.start, end: interval.end })),
    holidays: row.holidays,
    firstResponseMinutes: row.first_response_minutes,
    resolutionMinutes: row.resolution_minutes,
    effectiveFrom: row.effective_from.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  }
}

export function policyView(policy: SlaPolicy): SlaPolicyView {
  const { organizationId: _organizationId, ...view } = policy
  return view
}

export function policyCalendar(policy: Pick<SlaPolicy, 'timezone' | 'workingHours' | 'holidays'>): BusinessCalendar {
  return { timezone: policy.timezone, intervals: policy.workingHours, holidays: policy.holidays }
}

export async function getSlaPolicy(db: Db, organizationId: string): Promise<SlaPolicy | null> {
  const result = await db.query<PolicyRow>(`${POLICY_SELECT} WHERE organization_id = $1`, [organizationId])
  return result.rows[0] ? mapPolicy(result.rows[0]) : null
}

export async function listSlaPolicies(db: Db, organizationIds: string[]): Promise<Map<string, SlaPolicy>> {
  if (organizationIds.length === 0) return new Map()
  const result = await db.query<PolicyRow>(`${POLICY_SELECT} WHERE organization_id = ANY($1::uuid[])`, [organizationIds])
  return new Map(result.rows.map((row) => [row.organization_id, mapPolicy(row)]))
}

function normalized(input: SlaPolicyInput) {
  const workingHours = [...input.workingHours].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start))
  return { ...input, workingHours, holidays: [...input.holidays].sort() }
}

function sameSettings(current: SlaPolicy, next: ReturnType<typeof normalized>): boolean {
  return (
    current.enabled === next.enabled &&
    current.timezone === next.timezone &&
    current.firstResponseMinutes === next.firstResponseMinutes &&
    current.resolutionMinutes === next.resolutionMinutes &&
    JSON.stringify(current.workingHours) === JSON.stringify(next.workingHours) &&
    JSON.stringify(current.holidays) === JSON.stringify(next.holidays)
  )
}

/**
 * Creates or replaces the policy. Any change restarts `effective_from`, because earlier tickets were
 * handled under different (or no) targets and must not be judged against the new ones.
 */
export async function saveSlaPolicy(pool: Pool, input: SlaPolicyInput, actor: StaffActor): Promise<SlaPolicy> {
  const next = normalized(input)
  const problem = calendarProblem({ timezone: next.timezone, intervals: next.workingHours, holidays: next.holidays })
  if (problem) throw validationError(problem)
  await assertSupportedTimezone(pool, next.timezone)
  return withTransaction(pool, async (client) => {
    await client.query('SELECT 1 FROM organizations WHERE id = $1 FOR UPDATE', [next.organizationId])
    const current = await getSlaPolicy(client, next.organizationId)
    if (current && sameSettings(current, next)) return current
    const result = await client.query<PolicyRow>(
      `INSERT INTO support_sla_policies (organization_id, enabled, timezone, working_hours, holidays,
                                         first_response_minutes, resolution_minutes, effective_from, updated_by_staff_user_id)
       VALUES ($1, $2, $3, $4::jsonb, $5::date[], $6, $7, clock_timestamp(), $8)
       ON CONFLICT (organization_id) DO UPDATE SET
         enabled = EXCLUDED.enabled,
         timezone = EXCLUDED.timezone,
         working_hours = EXCLUDED.working_hours,
         holidays = EXCLUDED.holidays,
         first_response_minutes = EXCLUDED.first_response_minutes,
         resolution_minutes = EXCLUDED.resolution_minutes,
         effective_from = EXCLUDED.effective_from,
         updated_by_staff_user_id = EXCLUDED.updated_by_staff_user_id
       RETURNING organization_id`,
      [
        next.organizationId,
        next.enabled,
        next.timezone,
        JSON.stringify(next.workingHours),
        next.holidays,
        next.firstResponseMinutes,
        next.resolutionMinutes,
        actor.staffUserId,
      ],
    )
    await recordStaffAudit(client, actor, {
      action: 'SUPPORT_SLA_POLICY_UPDATED',
      resourceType: 'support_sla_policy',
      resourceId: result.rows[0].organization_id,
      organizationId: next.organizationId,
      metadata: {
        enabled: next.enabled,
        timezone: next.timezone,
        firstResponseMinutes: next.firstResponseMinutes,
        resolutionMinutes: next.resolutionMinutes,
        workingIntervals: next.workingHours.length,
        holidays: next.holidays.length,
      },
    })
    return (await getSlaPolicy(client, next.organizationId)) as SlaPolicy
  })
}
