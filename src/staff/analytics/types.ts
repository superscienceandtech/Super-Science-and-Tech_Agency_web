import type { CurrencyAmount, RangeView, Rate, Series } from '../../lib/analyticsFormat.ts'

export type ScopeView = {
  kind: 'ALL' | 'ORGANIZATION' | 'UNASSIGNED'
  organization: { name: string; slug: string } | null
}

type Envelope<T> = { range: RangeView; scope: ScopeView } & T
type Counts = Record<string, number>

export type DashboardData = Envelope<{
  crm: {
    totalLeads: number
    openLeads: number
    pipeline: Counts
    createdInPeriod: number
    wonOfCreated: number
    lostOfCreated: number
    winRate: Rate
  } | null
  projects: {
    total: number
    planned: number
    active: number
    onHold: number
    completed: number
    cancelled: number
    milestoneCompletion: Rate
    overdueMilestones: number
  } | null
  support: {
    open: number
    new: number
    pending: number
    openByPriority: Counts
    createdInPeriod: number
    resolvedInPeriod: number
    closedInPeriod: number
  } | null
  commercial: {
    proposals: { sentInPeriod: number; acceptedInPeriod: number } | null
    contracts: { active: number } | null
    invoices: { issuedInPeriod: number; invoicedInPeriod: CurrencyAmount[]; outstanding: CurrencyAmount[] } | null
    payments: { receivedInPeriod: CurrencyAmount[] } | null
  } | null
}>

export type CrmOrganizationRow = {
  organization: string
  slug: string | null
  totalLeads: number
  openLeads: number
  createdInPeriod: number
  wonOfCreated: number
  lostOfCreated: number
}

export type StageStat = {
  stage: string
  entered: number
  exited: number
  cohort: { entries: number; movedOn: number; stillInStage: number; next: Counts }
  completedStays: { count: number; averageSeconds: number | null; medianSeconds: number | null }
  currentStays: { count: number; averageElapsedSeconds: number | null } | null
}

export type StageHistory = {
  trackingSince: string | null
  untrackedLeads: number
  recordedChangesInPeriod: number
  stages: StageStat[]
  transitions: Array<{ from: string; to: string; count: number }>
  conversions: Array<{ from: string; to: string; rate: Rate }>
}

export type CrmData = Envelope<{
  leads: {
    current: { total: number; open: number; byStatus: Counts }
    period: { created: number; byStatus: Counts; bySource: Counts; won: number; lost: number; winRate: Rate }
  }
  stageHistory: StageHistory
  companies: { total: number; createdInPeriod: number } | null
  contacts: { total: number; createdInPeriod: number } | null
  activities: { period: { total: number; byType: Counts } } | null
  series: Series
  byOrganization: CrmOrganizationRow[]
}>

export type ProjectOrganizationRow = {
  organization: string
  slug: string
  totalProjects: number
  planned: number
  active: number
  onHold: number
  completed: number
  cancelled: number
  milestones: number
  milestonesCompleted: number
  overdueMilestones: number
  milestonesCompletedInPeriod: number
}

export type ProjectData = Envelope<{
  projects: { current: { total: number; byStatus: Counts }; period: { created: number } }
  milestones: {
    current: { total: number; byStatus: Counts; overdue: number; completion: Rate }
    period: { completed: number }
  }
  series: Series
  byOrganization: ProjectOrganizationRow[]
}>

export type SupportOrganizationRow = {
  organization: string
  slug: string
  createdInPeriod: number
  resolvedInPeriod: number
  open: number
  pending: number
  averageResolutionSeconds: number | null
}

export type SupportData = Envelope<{
  tickets: {
    current: { total: number; open: number; byStatus: Counts; openByPriority: Counts }
    period: {
      created: number
      byPriority: Counts
      byCategory: Counts
      resolved: number
      closed: number
      resolution: { sampleSize: number; averageSeconds: number | null }
      firstResponse: { sampleSize: number; averageSeconds: number | null }
    }
  }
  sla: SlaAnalytics
  series: Series
  byOrganization: SupportOrganizationRow[]
}>

export type SlaOutcome = { met: number; breached: number; pending: number; metRate: Rate; averageBusinessSeconds: number | null }
export type SlaResolutionOutcome = SlaOutcome & { excluded: number }

export type SlaAnalytics = {
  status: 'NOT_CONFIGURED' | 'AVAILABLE' | 'VOLUME_LIMIT'
  limit: number
  evaluatedTickets: number
  firstResponse: SlaOutcome | null
  resolution: SlaResolutionOutcome | null
  byOrganization: Array<{
    organization: string
    slug: string
    configured: boolean
    policy: { enabled: boolean; timezone: string; firstResponseMinutes: number; resolutionMinutes: number; effectiveFrom: string } | null
    evaluatedTickets: number
    firstResponse: SlaOutcome | null
    resolution: SlaResolutionOutcome | null
  }>
}

export type WorkingInterval = { day: number; start: string; end: string }

export type SlaPolicy = {
  enabled: boolean
  timezone: string
  workingHours: WorkingInterval[]
  holidays: string[]
  firstResponseMinutes: number
  resolutionMinutes: number
  effectiveFrom: string
  updatedAt: string
}

export type SlaPolicyData = {
  organization: { name: string; slug: string; timezone: string } | null
  policy: SlaPolicy | null
  canManage: boolean
}

export type StaffOperationsRow = {
  name: string
  status: 'ACTIVE' | 'DISABLED'
  support: {
    openAssigned: number
    resolvedInPeriod: number
    averageResolutionSeconds: number | null
    repliesInPeriod: number
    firstResponsesInPeriod: number
    averageFirstResponseSeconds: number | null
  } | null
  crm: { openLeadsOwned: number; ownedLeadsWonInPeriod: number; activitiesInPeriod: number | null } | null
}

export type StaffOperationsData = Envelope<{ members: StaffOperationsRow[]; truncated: boolean }>

export type CommercialOrganizationRow = {
  organization: string
  slug: string
  currency: string
  invoicesIssued: number
  invoiced: string
  received: string
  refunded: string
  outstanding: string
  overdue: string
}

export type CommercialData = Envelope<{
  proposals: {
    current: { byStatus: Counts }
    period: { sent: number; accepted: number; rejected: number; acceptance: Rate; acceptedValue: CurrencyAmount[] }
  } | null
  contracts: { current: { byStatus: Counts; active: number }; period: { signed: number } } | null
  invoices: {
    current: { byStatus: Counts; outstanding: CurrencyAmount[]; overdue: CurrencyAmount[] }
    period: { issued: number; invoiced: CurrencyAmount[] }
  } | null
  payments: {
    current: { byStatus: Counts }
    period: { recorded: number; byStatus: Counts; received: CurrencyAmount[]; refunded: CurrencyAmount[] }
  } | null
  series: { invoicesIssued: Series | null; paymentsReceived: Series | null }
  byOrganization: CommercialOrganizationRow[] | null
}>

export const REPORT_KEYS = ['organizations', 'crm', 'projects', 'support', 'commercial'] as const
export type ReportKey = (typeof REPORT_KEYS)[number]

export type ReportColumn = { key: string; label: string; type: 'text' | 'count' | 'money' | 'seconds' }

export type ReportData = Envelope<{
  report: { key: ReportKey; title: string; columns: ReportColumn[]; rows: Array<Record<string, string | number | null>> }
}>

export type ReportResponse = { data: ReportData; meta: { schemaVersion: number; rowCount: number; truncated: boolean } }

export const SCHEDULE_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY'] as const
export type ScheduleFrequency = (typeof SCHEDULE_FREQUENCIES)[number]

export type SavedReport = {
  id: string
  name: string
  reportKey: ReportKey
  range: { preset: RangeView['preset']; from: string | null; to: string | null }
  scope: { kind: ScopeView['kind']; organizationId: string | null; organization: { name: string; slug: string } | null }
  readable: boolean
  schedule: { frequency: ScheduleFrequency; enabled: boolean; nextRunAt: string; lastRunAt: string | null } | null
  createdAt: string
  updatedAt: string
}

export type ReportRun = {
  id: string
  status: 'SUCCEEDED' | 'SKIPPED' | 'FAILED'
  reason: string | null
  scheduledFor: string
  generatedAt: string
  range: { from: string; to: string; timezone: string } | null
  rowCount: number | null
  truncated: boolean | null
}
