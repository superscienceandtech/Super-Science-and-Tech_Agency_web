import type { StaffGrants } from '../auth/authorizationRepository.ts'
import type { ResolvedRange } from './dateRange.ts'
import type { AnalyticsScope } from './scope.ts'
import type { Db } from './sql.ts'

/**
 * Operational workload per staff member, for staff with a membership in the scoped organizations.
 * Every figure counts records of those organizations only. There is no score, ranking, or comparison:
 * rows are ordered by name and each number is a count or an average of stored timestamps.
 */
export const MAX_STAFF_ROWS = 500

export type StaffOperationsRow = {
  name: string
  status: 'ACTIVE' | 'DISABLED'
  support: {
    /** NEW, OPEN, or PENDING tickets currently assigned to this person. */
    openAssigned: number
    /** Tickets currently assigned to this person whose latest resolution falls in the period. */
    resolvedInPeriod: number
    averageResolutionSeconds: number | null
    /** Replies this person posted in the period. */
    repliesInPeriod: number
    /** Client-opened tickets where this person posted the first staff reply, in the period. */
    firstResponsesInPeriod: number
    averageFirstResponseSeconds: number | null
  } | null
  crm: {
    /** Leads not WON or LOST currently owned by this person. */
    openLeadsOwned: number
    /** Recorded changes to WON in the period on leads this person currently owns. */
    ownedLeadsWonInPeriod: number
    /** Activities this person logged in the period. Null without crm.activities.read. */
    activitiesInPeriod: number | null
  } | null
}

export type StaffOperations = { members: StaffOperationsRow[]; truncated: boolean }

type Row = {
  display_name: string
  status: 'ACTIVE' | 'DISABLED'
  open_assigned: number
  resolved: number
  average_resolution: string | null
  replies: number
  first_responses: number
  average_first_response: string | null
  open_leads: number
  leads_won: number
  activities: number
}

const number = (value: string | null) => (value === null ? null : Number(value))

export async function getStaffOperations(
  db: Db,
  input: { scope: AnalyticsScope; range: ResolvedRange; grants: StaffGrants },
): Promise<StaffOperations> {
  const { scope, range, grants } = input
  const organizations = scope.filter && scope.filter !== 'unassigned' ? [scope.filter] : scope.organizationIds
  const can = (permission: StaffGrants['permissions'][number]) => grants.permissions.includes(permission)
  const period = (column: string) => `(${column} >= $2::timestamptz AND ${column} < $3::timestamptz)`
  const inScope = (column: string) => `${column} = ANY($1::uuid[])`
  // Each source table is aggregated once, grouped by person, and joined to the member list.
  // Per-member subqueries would rescan the scoped tickets once per person.
  const result = await db.query<Row>(
    `WITH members AS (
       SELECT DISTINCT su.id, su.display_name, su.status
       FROM staff_users su
       JOIN staff_user_organizations suo ON suo.staff_user_id = su.id
       WHERE ${inScope('suo.organization_id')}
     ),
     tickets AS (
       SELECT t.assigned_staff_user_id AS id,
              count(*) FILTER (WHERE t.status IN ('NEW', 'OPEN', 'PENDING'))::int AS open_assigned,
              count(*) FILTER (WHERE ${period('t.resolved_at')})::int AS resolved,
              round(avg(extract(epoch FROM (t.resolved_at - t.created_at)))
                FILTER (WHERE ${period('t.resolved_at')} AND t.resolved_at >= t.created_at))::text AS average_resolution
       FROM support_tickets t
       WHERE t.assigned_staff_user_id IN (SELECT id FROM members) AND ${inScope('t.organization_id')}
       GROUP BY t.assigned_staff_user_id
     ),
     replies AS (
       SELECT msg.sender_staff_user_id AS id, count(*)::int AS total
       FROM support_ticket_messages msg
       JOIN support_tickets t ON t.id = msg.ticket_id
       WHERE msg.sender_staff_user_id IN (SELECT id FROM members) AND ${inScope('t.organization_id')} AND ${period('msg.created_at')}
       GROUP BY msg.sender_staff_user_id
     ),
     first_replies AS (
       SELECT DISTINCT ON (fm.ticket_id) fm.sender_staff_user_id AS id, fm.created_at, t.created_at AS ticket_created_at
       FROM support_ticket_messages fm
       JOIN support_tickets t ON t.id = fm.ticket_id
       WHERE fm.sender_type = 'STAFF' AND t.creator_type = 'CLIENT' AND ${inScope('t.organization_id')}
         AND t.created_at < $3::timestamptz
       ORDER BY fm.ticket_id, fm.created_at, fm.id
     ),
     firsts AS (
       SELECT f.id, count(*)::int AS total, round(avg(extract(epoch FROM (f.created_at - f.ticket_created_at))))::text AS average
       FROM first_replies f
       WHERE ${period('f.created_at')}
       GROUP BY f.id
     ),
     leads_owned AS (
       SELECT l.owner_id AS id, count(*)::int AS open_leads
       FROM leads l
       WHERE l.owner_id IN (SELECT id FROM members) AND ${inScope('l.organization_id')} AND l.status NOT IN ('WON', 'LOST')
       GROUP BY l.owner_id
     ),
     won AS (
       SELECT l.owner_id AS id, count(*)::int AS total
       FROM lead_status_history h
       JOIN leads l ON l.id = h.lead_id
       WHERE l.owner_id IN (SELECT id FROM members) AND ${inScope('l.organization_id')} AND h.to_status = 'WON' AND ${period('h.changed_at')}
       GROUP BY l.owner_id
     ),
     acts AS (
       SELECT a.actor_staff_user_id AS id, count(*)::int AS total
       FROM activities a
       JOIN leads l ON l.id = a.lead_id
       WHERE a.actor_staff_user_id IN (SELECT id FROM members) AND ${inScope('l.organization_id')} AND ${period('a.created_at')}
       GROUP BY a.actor_staff_user_id
     )
     SELECT m.display_name, m.status,
            coalesce(tickets.open_assigned, 0) AS open_assigned, coalesce(tickets.resolved, 0) AS resolved,
            tickets.average_resolution,
            coalesce(replies.total, 0) AS replies,
            coalesce(firsts.total, 0) AS first_responses, firsts.average AS average_first_response,
            coalesce(leads_owned.open_leads, 0) AS open_leads, coalesce(won.total, 0) AS leads_won,
            coalesce(acts.total, 0) AS activities
     FROM members m
     LEFT JOIN tickets ON tickets.id = m.id
     LEFT JOIN replies ON replies.id = m.id
     LEFT JOIN firsts ON firsts.id = m.id
     LEFT JOIN leads_owned ON leads_owned.id = m.id
     LEFT JOIN won ON won.id = m.id
     LEFT JOIN acts ON acts.id = m.id
     ORDER BY lower(m.display_name), m.display_name, m.id
     LIMIT ${MAX_STAFF_ROWS + 1}`,
    [organizations, range.start, range.end],
  )
  const support = can('support.tickets.read')
  const crm = can('crm.leads.read')
  const activities = can('crm.activities.read')
  const members = result.rows.slice(0, MAX_STAFF_ROWS).map(
    (row): StaffOperationsRow => ({
      name: row.display_name,
      status: row.status,
      support: support
        ? {
            openAssigned: row.open_assigned,
            resolvedInPeriod: row.resolved,
            averageResolutionSeconds: number(row.average_resolution),
            repliesInPeriod: row.replies,
            firstResponsesInPeriod: row.first_responses,
            averageFirstResponseSeconds: number(row.average_first_response),
          }
        : null,
      crm: crm
        ? { openLeadsOwned: row.open_leads, ownedLeadsWonInPeriod: row.leads_won, activitiesInPeriod: activities ? row.activities : null }
        : null,
    }),
  )
  return { members, truncated: result.rows.length > MAX_STAFF_ROWS }
}
