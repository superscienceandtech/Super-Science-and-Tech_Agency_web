-- P14.1 analytics hardening.
-- No business rows are changed and nothing is backfilled: lead history, SLA evaluation, and report schedules
-- all start empty and only describe events recorded after this migration.

-- Staff operational analytics and SLA configuration are MANAGER and ADMIN duties only.
INSERT INTO permissions (id, key, description) VALUES
  ('20000000-0000-4000-8000-000000000039', 'analytics.staff.read', 'Read factual operational workload figures for staff in accessible organizations'),
  ('20000000-0000-4000-8000-000000000040', 'support.sla.manage', 'Configure the support SLA policy and business calendar of an accessible organization')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.key IN ('MANAGER', 'ADMIN')
  AND p.key IN ('analytics.staff.read', 'support.sla.manage')
ON CONFLICT DO NOTHING;

-- Every existing organization keeps UTC, so existing analytics periods do not move.
-- The application validates IANA identifiers against both the runtime and pg_timezone_names.
ALTER TABLE organizations ADD COLUMN timezone TEXT NOT NULL DEFAULT 'UTC';
ALTER TABLE organizations
  ADD CONSTRAINT organizations_timezone_check CHECK (timezone ~ '^[A-Za-z][A-Za-z0-9_+/-]{0,63}$');

-- One row per recorded lead status change, including the initial status at creation.
-- Leads created before this migration have no rows: their history is unknown and is not invented.
-- Scope is always taken from the lead's current organization through a join, never copied here.
CREATE TABLE lead_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  changed_by_staff_user_id UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT lead_status_history_to_check CHECK (
    to_status IN ('NEW', 'CONTACTED', 'QUALIFIED', 'DISCOVERY', 'PROPOSAL', 'WON', 'LOST')
  ),
  CONSTRAINT lead_status_history_from_check CHECK (
    from_status IS NULL OR from_status IN ('NEW', 'CONTACTED', 'QUALIFIED', 'DISCOVERY', 'PROPOSAL', 'WON', 'LOST')
  ),
  CONSTRAINT lead_status_history_change_check CHECK (from_status IS DISTINCT FROM to_status)
);

CREATE INDEX lead_status_history_lead_idx ON lead_status_history (lead_id, changed_at, id);
CREATE INDEX lead_status_history_changed_idx ON lead_status_history (changed_at);

-- Support SLA foundation: one policy per organization. Targets are business minutes measured on the
-- policy's own weekly calendar and holidays. Tickets created before effective_from are never evaluated.
CREATE TABLE support_sla_policies (
  organization_id UUID PRIMARY KEY REFERENCES organizations (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  enabled BOOLEAN NOT NULL,
  timezone TEXT NOT NULL,
  working_hours JSONB NOT NULL,
  holidays DATE[] NOT NULL DEFAULT '{}',
  first_response_minutes INTEGER NOT NULL,
  resolution_minutes INTEGER NOT NULL,
  effective_from TIMESTAMPTZ NOT NULL,
  updated_by_staff_user_id UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  CONSTRAINT support_sla_policies_timezone_check CHECK (timezone ~ '^[A-Za-z][A-Za-z0-9_+/-]{0,63}$'),
  CONSTRAINT support_sla_policies_hours_check CHECK (jsonb_typeof(working_hours) = 'array'),
  CONSTRAINT support_sla_policies_holidays_check CHECK (cardinality(holidays) <= 366),
  CONSTRAINT support_sla_policies_first_response_check CHECK (first_response_minutes BETWEEN 1 AND 525600),
  CONSTRAINT support_sla_policies_resolution_check CHECK (resolution_minutes BETWEEN 1 AND 525600)
);

CREATE TRIGGER support_sla_policies_set_updated_at
BEFORE UPDATE ON support_sla_policies
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- First staff reply lookups for first-response time.
CREATE INDEX support_ticket_messages_ticket_staff_idx
  ON support_ticket_messages (ticket_id, created_at) WHERE sender_type = 'STAFF';

-- Saved reports are private staff-domain configuration: a report key, a date-range rule, and a scope.
-- No SQL, filter expressions, or report output are stored here.
CREATE TABLE analytics_saved_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  owner_staff_user_id UUID NOT NULL REFERENCES staff_users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  report_key TEXT NOT NULL,
  range_preset TEXT NOT NULL,
  range_from DATE,
  range_to DATE,
  scope_kind TEXT NOT NULL,
  organization_id UUID REFERENCES organizations (id) ON DELETE CASCADE,
  CONSTRAINT analytics_saved_reports_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  CONSTRAINT analytics_saved_reports_key_check CHECK (report_key IN ('crm', 'projects', 'support', 'commercial', 'organizations')),
  CONSTRAINT analytics_saved_reports_preset_check CHECK (
    range_preset IN ('TODAY', 'LAST_7_DAYS', 'LAST_30_DAYS', 'LAST_90_DAYS', 'THIS_MONTH', 'LAST_MONTH', 'THIS_QUARTER', 'THIS_YEAR', 'CUSTOM')
  ),
  CONSTRAINT analytics_saved_reports_custom_check CHECK (
    (range_preset = 'CUSTOM') = (range_from IS NOT NULL AND range_to IS NOT NULL)
    AND (range_from IS NULL) = (range_to IS NULL)
  ),
  CONSTRAINT analytics_saved_reports_scope_check CHECK (
    (scope_kind = 'ORGANIZATION' AND organization_id IS NOT NULL)
    OR (scope_kind IN ('ALL', 'UNASSIGNED') AND organization_id IS NULL)
  ),
  CONSTRAINT analytics_saved_reports_owner_name_key UNIQUE (owner_staff_user_id, name)
);

CREATE TRIGGER analytics_saved_reports_set_updated_at
BEFORE UPDATE ON analytics_saved_reports
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX analytics_saved_reports_owner_idx ON analytics_saved_reports (owner_staff_user_id, created_at DESC);

-- At most one schedule per saved report. An external scheduler runs `npm run reports:run-due`;
-- the API process never runs timers. Delivery (email) does not exist: runs are stored for download.
CREATE TABLE analytics_report_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  saved_report_id UUID NOT NULL REFERENCES analytics_saved_reports (id) ON DELETE CASCADE,
  owner_staff_user_id UUID NOT NULL REFERENCES staff_users (id) ON DELETE CASCADE,
  frequency TEXT NOT NULL,
  enabled BOOLEAN NOT NULL,
  next_run_at TIMESTAMPTZ NOT NULL,
  last_run_at TIMESTAMPTZ,
  CONSTRAINT analytics_report_schedules_report_key UNIQUE (saved_report_id),
  CONSTRAINT analytics_report_schedules_frequency_check CHECK (frequency IN ('DAILY', 'WEEKLY', 'MONTHLY'))
);

CREATE TRIGGER analytics_report_schedules_set_updated_at
BEFORE UPDATE ON analytics_report_schedules
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX analytics_report_schedules_due_idx ON analytics_report_schedules (next_run_at) WHERE enabled;
CREATE INDEX analytics_report_schedules_owner_idx ON analytics_report_schedules (owner_staff_user_id);

-- One row per schedule slot. The stored report is the same bounded DTO the report endpoint returns.
-- scope_organization_ids records exactly which organizations the stored figures cover, so a download
-- can be refused after the owner loses access to any of them.
CREATE TABLE analytics_report_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES analytics_report_schedules (id) ON DELETE CASCADE,
  owner_staff_user_id UUID NOT NULL REFERENCES staff_users (id) ON DELETE CASCADE,
  report_key TEXT NOT NULL,
  scheduled_for TIMESTAMPTZ NOT NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  status TEXT NOT NULL,
  reason TEXT,
  scope_kind TEXT,
  scope_organization_ids UUID[] NOT NULL DEFAULT '{}',
  range_from DATE,
  range_to DATE,
  timezone TEXT,
  row_count INTEGER,
  truncated BOOLEAN,
  report JSONB,
  CONSTRAINT analytics_report_runs_slot_key UNIQUE (schedule_id, scheduled_for),
  CONSTRAINT analytics_report_runs_status_check CHECK (status IN ('SUCCEEDED', 'SKIPPED', 'FAILED')),
  CONSTRAINT analytics_report_runs_reason_check CHECK (
    reason IS NULL OR reason IN ('OWNER_DISABLED', 'PERMISSION_REVOKED', 'ORGANIZATION_UNAVAILABLE', 'CUSTOM_RANGE', 'ERROR')
  ),
  CONSTRAINT analytics_report_runs_result_check CHECK (
    (status = 'SUCCEEDED' AND report IS NOT NULL AND reason IS NULL)
    OR (status <> 'SUCCEEDED' AND report IS NULL AND reason IS NOT NULL)
  )
);

CREATE INDEX analytics_report_runs_schedule_idx ON analytics_report_runs (schedule_id, generated_at DESC);
CREATE INDEX analytics_report_runs_owner_idx ON analytics_report_runs (owner_staff_user_id);
