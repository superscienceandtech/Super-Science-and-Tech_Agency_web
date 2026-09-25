-- P4 CRM foundation. Identifiers are UUID (PostgreSQL gen_random_uuid()).
-- Timestamps are timestamptz. updated_at is maintained by trigger.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TABLE companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  name TEXT NOT NULL,
  website TEXT,
  industry TEXT,
  size TEXT,
  country TEXT,
  notes TEXT
);

CREATE TRIGGER companies_set_updated_at
BEFORE UPDATE ON companies
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  phone TEXT,
  company_id UUID REFERENCES companies (id) ON DELETE SET NULL,
  job_title TEXT,
  notes TEXT,
  CONSTRAINT contacts_email_key UNIQUE (email)
);

CREATE INDEX contacts_company_id_idx ON contacts (company_id);

CREATE TRIGGER contacts_set_updated_at
BEFORE UPDATE ON contacts
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL,
  source TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  company_id UUID REFERENCES companies (id) ON DELETE SET NULL,
  contact_id UUID REFERENCES contacts (id) ON DELETE SET NULL,
  service_interest TEXT,
  project_type TEXT,
  budget_range TEXT,
  timeline TEXT,
  summary TEXT NOT NULL,
  qualification_notes TEXT,
  owner_id UUID,
  CONSTRAINT leads_status_check CHECK (
    status IN ('NEW', 'CONTACTED', 'QUALIFIED', 'DISCOVERY', 'PROPOSAL', 'WON', 'LOST')
  ),
  CONSTRAINT leads_source_check CHECK (
    source IN ('website', 'email', 'referral', 'other')
  )
);

CREATE INDEX leads_status_idx ON leads (status);
CREATE INDEX leads_email_idx ON leads (email);
CREATE INDEX leads_company_id_idx ON leads (company_id);
CREATE INDEX leads_contact_id_idx ON leads (contact_id);

CREATE TRIGGER leads_set_updated_at
BEFORE UPDATE ON leads
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE project_inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  company_name TEXT,
  industry TEXT,
  project_type TEXT NOT NULL,
  service_interest TEXT,
  budget_range TEXT,
  timeline TEXT,
  problem TEXT NOT NULL,
  outcome TEXT,
  current_system TEXT,
  additional TEXT,
  source TEXT NOT NULL,
  source_url TEXT,
  consent BOOLEAN NOT NULL,
  contact_id UUID REFERENCES contacts (id) ON DELETE SET NULL,
  company_id UUID REFERENCES companies (id) ON DELETE SET NULL,
  lead_id UUID REFERENCES leads (id) ON DELETE SET NULL
);

CREATE INDEX project_inquiries_email_idx ON project_inquiries (email);
CREATE INDEX project_inquiries_lead_id_idx ON project_inquiries (lead_id);
CREATE INDEX project_inquiries_contact_id_idx ON project_inquiries (contact_id);

CREATE TABLE activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  type TEXT NOT NULL,
  lead_id UUID NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'system',
  CONSTRAINT activities_type_check CHECK (
    type IN ('NOTE', 'EMAIL', 'CALL', 'MEETING', 'STATUS_CHANGE')
  )
);

CREATE INDEX activities_lead_id_idx ON activities (lead_id);
CREATE INDEX activities_created_at_idx ON activities (created_at);
