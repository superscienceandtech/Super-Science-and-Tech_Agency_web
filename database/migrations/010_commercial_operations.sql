-- P12 commercial operations foundation.
-- Organization is the tenant boundary; a commercial account belongs to exactly one organization.
-- Money is NUMERIC only. No financial rows, payments, or accounts are seeded.
-- Payments are records of money movement. This schema does not process payments or store card data.

INSERT INTO permissions (id, key, description) VALUES
  ('20000000-0000-4000-8000-000000000013', 'commercial.accounts.read', 'List and read commercial accounts'),
  ('20000000-0000-4000-8000-000000000014', 'commercial.accounts.create', 'Create commercial accounts'),
  ('20000000-0000-4000-8000-000000000015', 'commercial.accounts.update', 'Update commercial accounts'),
  ('20000000-0000-4000-8000-000000000016', 'commercial.proposals.read', 'List and read proposals'),
  ('20000000-0000-4000-8000-000000000017', 'commercial.proposals.create', 'Create proposals'),
  ('20000000-0000-4000-8000-000000000018', 'commercial.proposals.update', 'Update proposals and record proposal outcomes'),
  ('20000000-0000-4000-8000-000000000019', 'commercial.proposals.send', 'Mark a draft proposal as sent'),
  ('20000000-0000-4000-8000-000000000020', 'commercial.contracts.read', 'List and read contracts'),
  ('20000000-0000-4000-8000-000000000021', 'commercial.contracts.create', 'Create contracts'),
  ('20000000-0000-4000-8000-000000000022', 'commercial.contracts.update', 'Update contracts and contract status'),
  ('20000000-0000-4000-8000-000000000023', 'commercial.invoices.read', 'List and read invoices'),
  ('20000000-0000-4000-8000-000000000024', 'commercial.invoices.create', 'Create draft invoices'),
  ('20000000-0000-4000-8000-000000000025', 'commercial.invoices.update', 'Update draft invoices, void, cancel, or mark overdue'),
  ('20000000-0000-4000-8000-000000000026', 'commercial.invoices.issue', 'Issue a draft invoice'),
  ('20000000-0000-4000-8000-000000000027', 'commercial.payments.read', 'List and read payment records'),
  ('20000000-0000-4000-8000-000000000028', 'commercial.payments.create', 'Record payments and payment outcomes')
ON CONFLICT (key) DO NOTHING;

-- VIEWER and STAFF are CRM roles and receive no financial access.
-- SALES: accounts and proposals, contract read-only. No invoices or payments.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.key = 'SALES'
  AND p.key IN (
    'commercial.accounts.read',
    'commercial.accounts.create',
    'commercial.accounts.update',
    'commercial.proposals.read',
    'commercial.proposals.create',
    'commercial.proposals.update',
    'commercial.proposals.send',
    'commercial.contracts.read'
  )
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.key IN ('MANAGER', 'ADMIN')
  AND p.key LIKE 'commercial.%'
ON CONFLICT DO NOTHING;

INSERT INTO client_permissions (id, key, description) VALUES
  ('40000000-0000-4000-8000-000000000008', 'portal.commercial.read', 'Read the commercial overview for the active organization'),
  ('40000000-0000-4000-8000-000000000009', 'portal.proposals.read', 'Read proposals shared with the active organization'),
  ('40000000-0000-4000-8000-000000000010', 'portal.contracts.read', 'Read contracts shared with the active organization'),
  ('40000000-0000-4000-8000-000000000011', 'portal.invoices.read', 'Read issued invoices for the active organization'),
  ('40000000-0000-4000-8000-000000000012', 'portal.payments.read', 'Read payment records for the active organization')
ON CONFLICT (key) DO NOTHING;

INSERT INTO client_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM client_roles r
CROSS JOIN client_permissions p
WHERE r.key IN ('CLIENT_VIEWER', 'CLIENT_MEMBER', 'CLIENT_ADMIN')
  AND p.key IN ('portal.commercial.read', 'portal.proposals.read', 'portal.contracts.read')
ON CONFLICT DO NOTHING;

INSERT INTO client_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM client_roles r
CROSS JOIN client_permissions p
WHERE r.key IN ('CLIENT_MEMBER', 'CLIENT_ADMIN')
  AND p.key IN ('portal.invoices.read', 'portal.payments.read')
ON CONFLICT DO NOTHING;

-- Lets a commercial account reference a company only inside the same organization.
ALTER TABLE companies
  ADD CONSTRAINT companies_id_organization_id_key UNIQUE (id, organization_id);

-- Gapless document numbering. The row lock is held until the creating transaction commits.
CREATE TABLE commercial_number_sequences (
  kind TEXT PRIMARY KEY,
  prefix TEXT NOT NULL,
  next_value BIGINT NOT NULL DEFAULT 1,
  CONSTRAINT commercial_number_sequences_kind_check CHECK (kind IN ('PROPOSAL', 'CONTRACT', 'INVOICE', 'PAYMENT')),
  CONSTRAINT commercial_number_sequences_next_value_check CHECK (next_value > 0)
);

INSERT INTO commercial_number_sequences (kind, prefix) VALUES
  ('PROPOSAL', 'PROP'),
  ('CONTRACT', 'CON'),
  ('INVOICE', 'INV'),
  ('PAYMENT', 'PAY')
ON CONFLICT (kind) DO NOTHING;

CREATE TABLE commercial_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  organization_id UUID NOT NULL REFERENCES organizations (id) ON DELETE RESTRICT,
  company_id UUID,
  name TEXT NOT NULL,
  billing_email TEXT,
  billing_address TEXT,
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_by_staff_user_id UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  CONSTRAINT commercial_accounts_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  CONSTRAINT commercial_accounts_currency_check CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT commercial_accounts_status_check CHECK (status IN ('ACTIVE', 'INACTIVE')),
  CONSTRAINT commercial_accounts_id_organization_id_key UNIQUE (id, organization_id),
  CONSTRAINT commercial_accounts_id_organization_id_currency_key UNIQUE (id, organization_id, currency),
  CONSTRAINT commercial_accounts_company_fkey FOREIGN KEY (company_id, organization_id)
    REFERENCES companies (id, organization_id) ON DELETE RESTRICT
);

CREATE TRIGGER commercial_accounts_set_updated_at
BEFORE UPDATE ON commercial_accounts
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE UNIQUE INDEX commercial_accounts_organization_name_key
  ON commercial_accounts (organization_id, lower(name));
CREATE INDEX commercial_accounts_organization_created_idx
  ON commercial_accounts (organization_id, created_at DESC, id DESC);
CREATE INDEX commercial_accounts_company_id_idx ON commercial_accounts (company_id);

CREATE TABLE proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  organization_id UUID NOT NULL,
  commercial_account_id UUID NOT NULL,
  proposal_number TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  currency TEXT NOT NULL,
  subtotal NUMERIC(18, 2) NOT NULL DEFAULT 0,
  discount NUMERIC(18, 2) NOT NULL DEFAULT 0,
  tax NUMERIC(18, 2) NOT NULL DEFAULT 0,
  total NUMERIC(18, 2) NOT NULL DEFAULT 0,
  valid_until DATE,
  notes TEXT,
  sent_at TIMESTAMPTZ,
  viewed_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  rejected_at TIMESTAMPTZ,
  created_by_staff_user_id UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  CONSTRAINT proposals_proposal_number_key UNIQUE (proposal_number),
  CONSTRAINT proposals_id_account_key UNIQUE (id, commercial_account_id),
  CONSTRAINT proposals_account_fkey FOREIGN KEY (commercial_account_id, organization_id, currency)
    REFERENCES commercial_accounts (id, organization_id, currency) ON DELETE RESTRICT,
  CONSTRAINT proposals_title_check CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  CONSTRAINT proposals_status_check CHECK (
    status IN ('DRAFT', 'SENT', 'VIEWED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED')
  ),
  CONSTRAINT proposals_currency_check CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT proposals_amounts_check CHECK (
    subtotal >= 0 AND discount >= 0 AND tax >= 0 AND total >= 0 AND discount <= subtotal
  ),
  CONSTRAINT proposals_total_check CHECK (total = subtotal - discount + tax),
  CONSTRAINT proposals_sent_check CHECK (status IN ('DRAFT', 'CANCELLED') OR sent_at IS NOT NULL)
);

CREATE TRIGGER proposals_set_updated_at
BEFORE UPDATE ON proposals
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX proposals_organization_created_idx ON proposals (organization_id, created_at DESC, id DESC);
CREATE INDEX proposals_account_id_idx ON proposals (commercial_account_id);
CREATE INDEX proposals_status_idx ON proposals (organization_id, status);

CREATE TABLE proposal_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id UUID NOT NULL REFERENCES proposals (id) ON DELETE RESTRICT,
  position INTEGER NOT NULL,
  description TEXT NOT NULL,
  quantity NUMERIC(12, 4) NOT NULL,
  unit_price NUMERIC(18, 2) NOT NULL,
  discount NUMERIC(18, 2) NOT NULL DEFAULT 0,
  tax NUMERIC(18, 2) NOT NULL DEFAULT 0,
  line_total NUMERIC(18, 2) NOT NULL,
  CONSTRAINT proposal_items_position_key UNIQUE (proposal_id, position),
  CONSTRAINT proposal_items_position_check CHECK (position >= 1),
  CONSTRAINT proposal_items_description_check CHECK (length(btrim(description)) BETWEEN 1 AND 500),
  CONSTRAINT proposal_items_amounts_check CHECK (
    quantity > 0 AND unit_price >= 0 AND discount >= 0 AND tax >= 0
    AND discount <= round(quantity * unit_price, 2)
  ),
  CONSTRAINT proposal_items_line_total_check CHECK (line_total = round(quantity * unit_price, 2) - discount + tax)
);

CREATE TABLE contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  organization_id UUID NOT NULL,
  commercial_account_id UUID NOT NULL,
  proposal_id UUID,
  contract_number TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  effective_date DATE,
  start_date DATE,
  end_date DATE,
  signed_at TIMESTAMPTZ,
  notes TEXT,
  shared_at TIMESTAMPTZ,
  created_by_staff_user_id UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  CONSTRAINT contracts_contract_number_key UNIQUE (contract_number),
  CONSTRAINT contracts_id_account_key UNIQUE (id, commercial_account_id),
  CONSTRAINT contracts_account_fkey FOREIGN KEY (commercial_account_id, organization_id)
    REFERENCES commercial_accounts (id, organization_id) ON DELETE RESTRICT,
  CONSTRAINT contracts_proposal_fkey FOREIGN KEY (proposal_id, commercial_account_id)
    REFERENCES proposals (id, commercial_account_id) ON DELETE RESTRICT,
  CONSTRAINT contracts_title_check CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  CONSTRAINT contracts_status_check CHECK (
    status IN ('DRAFT', 'PENDING_SIGNATURE', 'ACTIVE', 'EXPIRED', 'TERMINATED', 'CANCELLED')
  ),
  CONSTRAINT contracts_dates_check CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date),
  CONSTRAINT contracts_signed_check CHECK (status NOT IN ('ACTIVE', 'EXPIRED', 'TERMINATED') OR signed_at IS NOT NULL)
);

CREATE TRIGGER contracts_set_updated_at
BEFORE UPDATE ON contracts
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX contracts_organization_created_idx ON contracts (organization_id, created_at DESC, id DESC);
CREATE INDEX contracts_account_id_idx ON contracts (commercial_account_id);
CREATE INDEX contracts_proposal_id_idx ON contracts (proposal_id);
CREATE INDEX contracts_status_idx ON contracts (organization_id, status);

CREATE TABLE invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  organization_id UUID NOT NULL,
  commercial_account_id UUID NOT NULL,
  contract_id UUID,
  proposal_id UUID,
  invoice_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  currency TEXT NOT NULL,
  issue_date DATE,
  due_date DATE,
  subtotal NUMERIC(18, 2) NOT NULL DEFAULT 0,
  discount NUMERIC(18, 2) NOT NULL DEFAULT 0,
  tax NUMERIC(18, 2) NOT NULL DEFAULT 0,
  total NUMERIC(18, 2) NOT NULL DEFAULT 0,
  amount_paid NUMERIC(18, 2) NOT NULL DEFAULT 0,
  amount_due NUMERIC(18, 2) NOT NULL DEFAULT 0,
  notes TEXT,
  issued_at TIMESTAMPTZ,
  created_by_staff_user_id UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  CONSTRAINT invoices_invoice_number_key UNIQUE (invoice_number),
  CONSTRAINT invoices_id_account_currency_key UNIQUE (id, commercial_account_id, currency),
  CONSTRAINT invoices_account_fkey FOREIGN KEY (commercial_account_id, organization_id, currency)
    REFERENCES commercial_accounts (id, organization_id, currency) ON DELETE RESTRICT,
  CONSTRAINT invoices_contract_fkey FOREIGN KEY (contract_id, commercial_account_id)
    REFERENCES contracts (id, commercial_account_id) ON DELETE RESTRICT,
  CONSTRAINT invoices_proposal_fkey FOREIGN KEY (proposal_id, commercial_account_id)
    REFERENCES proposals (id, commercial_account_id) ON DELETE RESTRICT,
  CONSTRAINT invoices_status_check CHECK (
    status IN ('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'VOID', 'CANCELLED')
  ),
  CONSTRAINT invoices_currency_check CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT invoices_amounts_check CHECK (
    subtotal >= 0 AND discount >= 0 AND tax >= 0 AND total >= 0 AND discount <= subtotal
    AND amount_paid >= 0 AND amount_paid <= total
  ),
  CONSTRAINT invoices_total_check CHECK (total = subtotal - discount + tax),
  CONSTRAINT invoices_amount_due_check CHECK (amount_due = total - amount_paid),
  CONSTRAINT invoices_dates_check CHECK (issue_date IS NULL OR due_date IS NULL OR due_date >= issue_date),
  CONSTRAINT invoices_issued_check CHECK (
    status IN ('DRAFT', 'VOID', 'CANCELLED')
    OR (issued_at IS NOT NULL AND issue_date IS NOT NULL AND due_date IS NOT NULL)
  ),
  CONSTRAINT invoices_paid_check CHECK (status <> 'PAID' OR amount_due = 0),
  CONSTRAINT invoices_unpaid_draft_check CHECK (status <> 'DRAFT' OR amount_paid = 0)
);

CREATE TRIGGER invoices_set_updated_at
BEFORE UPDATE ON invoices
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX invoices_organization_created_idx ON invoices (organization_id, created_at DESC, id DESC);
CREATE INDEX invoices_account_id_idx ON invoices (commercial_account_id);
CREATE INDEX invoices_contract_id_idx ON invoices (contract_id);
CREATE INDEX invoices_proposal_id_idx ON invoices (proposal_id);
CREATE INDEX invoices_status_idx ON invoices (organization_id, status);

CREATE TABLE invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices (id) ON DELETE RESTRICT,
  position INTEGER NOT NULL,
  description TEXT NOT NULL,
  quantity NUMERIC(12, 4) NOT NULL,
  unit_price NUMERIC(18, 2) NOT NULL,
  discount NUMERIC(18, 2) NOT NULL DEFAULT 0,
  tax NUMERIC(18, 2) NOT NULL DEFAULT 0,
  line_total NUMERIC(18, 2) NOT NULL,
  CONSTRAINT invoice_items_position_key UNIQUE (invoice_id, position),
  CONSTRAINT invoice_items_position_check CHECK (position >= 1),
  CONSTRAINT invoice_items_description_check CHECK (length(btrim(description)) BETWEEN 1 AND 500),
  CONSTRAINT invoice_items_amounts_check CHECK (
    quantity > 0 AND unit_price >= 0 AND discount >= 0 AND tax >= 0
    AND discount <= round(quantity * unit_price, 2)
  ),
  CONSTRAINT invoice_items_line_total_check CHECK (line_total = round(quantity * unit_price, 2) - discount + tax)
);

CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  organization_id UUID NOT NULL,
  commercial_account_id UUID NOT NULL,
  invoice_id UUID NOT NULL,
  payment_number TEXT NOT NULL,
  amount NUMERIC(18, 2) NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  method TEXT NOT NULL,
  provider TEXT,
  provider_reference TEXT,
  paid_at TIMESTAMPTZ,
  refunded_at TIMESTAMPTZ,
  created_by_staff_user_id UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  CONSTRAINT payments_payment_number_key UNIQUE (payment_number),
  CONSTRAINT payments_account_fkey FOREIGN KEY (commercial_account_id, organization_id)
    REFERENCES commercial_accounts (id, organization_id) ON DELETE RESTRICT,
  CONSTRAINT payments_invoice_fkey FOREIGN KEY (invoice_id, commercial_account_id, currency)
    REFERENCES invoices (id, commercial_account_id, currency) ON DELETE RESTRICT,
  CONSTRAINT payments_amount_check CHECK (amount > 0),
  CONSTRAINT payments_currency_check CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT payments_status_check CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'REFUNDED')),
  CONSTRAINT payments_method_check CHECK (method IN ('CARD', 'BANK_TRANSFER', 'CASH', 'OTHER')),
  CONSTRAINT payments_paid_check CHECK (status NOT IN ('SUCCEEDED', 'REFUNDED') OR paid_at IS NOT NULL),
  CONSTRAINT payments_refunded_check CHECK (status <> 'REFUNDED' OR refunded_at IS NOT NULL),
  CONSTRAINT payments_provider_check CHECK (provider IS NULL OR length(provider) <= 80),
  CONSTRAINT payments_provider_reference_check CHECK (provider_reference IS NULL OR length(provider_reference) <= 120)
);

CREATE TRIGGER payments_set_updated_at
BEFORE UPDATE ON payments
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX payments_organization_created_idx ON payments (organization_id, created_at DESC, id DESC);
CREATE INDEX payments_invoice_id_idx ON payments (invoice_id);
CREATE INDEX payments_account_id_idx ON payments (commercial_account_id);
CREATE INDEX payments_status_idx ON payments (organization_id, status);
