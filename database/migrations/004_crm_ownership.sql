-- P5E CRM ownership. Existing rows stay unassigned (organization_id NULL).
-- That is the intake/unassigned pool. No fake customer organizations are created.

CREATE TABLE organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  status TEXT NOT NULL,
  CONSTRAINT organizations_slug_key UNIQUE (slug),
  CONSTRAINT organizations_status_check CHECK (status IN ('ACTIVE', 'DISABLED'))
);

CREATE TRIGGER organizations_set_updated_at
BEFORE UPDATE ON organizations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE staff_user_organizations (
  staff_user_id UUID NOT NULL REFERENCES staff_users (id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (staff_user_id, organization_id)
);

CREATE INDEX staff_user_organizations_organization_id_idx
  ON staff_user_organizations (organization_id);

ALTER TABLE companies
  ADD COLUMN organization_id UUID REFERENCES organizations (id) ON DELETE RESTRICT;

ALTER TABLE contacts
  ADD COLUMN organization_id UUID REFERENCES organizations (id) ON DELETE RESTRICT;

ALTER TABLE leads
  ADD COLUMN organization_id UUID REFERENCES organizations (id) ON DELETE RESTRICT;

ALTER TABLE project_inquiries
  ADD COLUMN organization_id UUID REFERENCES organizations (id) ON DELETE RESTRICT;

CREATE INDEX companies_organization_id_idx ON companies (organization_id);
CREATE INDEX contacts_organization_id_idx ON contacts (organization_id);
CREATE INDEX leads_organization_id_idx ON leads (organization_id);
CREATE INDEX project_inquiries_organization_id_idx ON project_inquiries (organization_id);

-- Contacts may share an email across organizations. One unassigned contact per email.
ALTER TABLE contacts DROP CONSTRAINT contacts_email_key;
CREATE UNIQUE INDEX contacts_email_org_key
  ON contacts (lower(email), organization_id)
  WHERE organization_id IS NOT NULL;
CREATE UNIQUE INDEX contacts_email_unassigned_key
  ON contacts (lower(email))
  WHERE organization_id IS NULL;
