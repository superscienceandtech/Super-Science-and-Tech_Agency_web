-- P5C staff RBAC. Existing staff_users are not assigned a role.
-- Authentication still works; CRM operations stay denied until a role is assigned.

CREATE TABLE roles (
  id UUID PRIMARY KEY,
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT roles_key_key UNIQUE (key)
);

CREATE TABLE permissions (
  id UUID PRIMARY KEY,
  key TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT permissions_key_key UNIQUE (key)
);

CREATE TABLE role_permissions (
  role_id UUID NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions (id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE staff_user_roles (
  staff_user_id UUID NOT NULL REFERENCES staff_users (id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (staff_user_id, role_id)
);

CREATE INDEX staff_user_roles_role_id_idx ON staff_user_roles (role_id);
CREATE INDEX role_permissions_permission_id_idx ON role_permissions (permission_id);

-- Deterministic system roles.
INSERT INTO roles (id, key, name, description) VALUES
  ('10000000-0000-4000-8000-000000000001', 'ADMIN', 'Admin', 'Full CRM and staff authorization administration.'),
  ('10000000-0000-4000-8000-000000000002', 'MANAGER', 'Manager', 'Operational CRM management. No staff role administration.'),
  ('10000000-0000-4000-8000-000000000003', 'SALES', 'Sales', 'Lead, company, contact, and activity operations.'),
  ('10000000-0000-4000-8000-000000000004', 'STAFF', 'Staff', 'Read CRM records and record assigned work activities.'),
  ('10000000-0000-4000-8000-000000000005', 'VIEWER', 'Viewer', 'Read-only CRM access.')
ON CONFLICT (key) DO NOTHING;

-- Permissions that match existing CRM and authorization operations only.
INSERT INTO permissions (id, key, description) VALUES
  ('20000000-0000-4000-8000-000000000001', 'crm.leads.read', 'List and read leads'),
  ('20000000-0000-4000-8000-000000000002', 'crm.leads.create', 'Create leads'),
  ('20000000-0000-4000-8000-000000000003', 'crm.leads.update', 'Update leads'),
  ('20000000-0000-4000-8000-000000000004', 'crm.companies.read', 'List companies'),
  ('20000000-0000-4000-8000-000000000005', 'crm.companies.create', 'Create companies'),
  ('20000000-0000-4000-8000-000000000006', 'crm.contacts.read', 'List contacts'),
  ('20000000-0000-4000-8000-000000000007', 'crm.contacts.create', 'Create contacts'),
  ('20000000-0000-4000-8000-000000000008', 'crm.activities.read', 'List lead activities'),
  ('20000000-0000-4000-8000-000000000009', 'crm.activities.create', 'Create lead activities'),
  ('20000000-0000-4000-8000-000000000010', 'staff.users.read', 'Read staff authorization metadata'),
  ('20000000-0000-4000-8000-000000000011', 'staff.users.manage', 'Assign and change staff roles')
ON CONFLICT (key) DO NOTHING;

-- VIEWER: CRM reads
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.key = 'VIEWER'
  AND p.key IN (
    'crm.leads.read',
    'crm.companies.read',
    'crm.contacts.read',
    'crm.activities.read'
  )
ON CONFLICT DO NOTHING;

-- STAFF: reads + activity notes
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.key = 'STAFF'
  AND p.key IN (
    'crm.leads.read',
    'crm.companies.read',
    'crm.contacts.read',
    'crm.activities.read',
    'crm.activities.create'
  )
ON CONFLICT DO NOTHING;

-- SALES: sales CRM operations, no staff administration
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.key = 'SALES'
  AND p.key IN (
    'crm.leads.read',
    'crm.leads.create',
    'crm.leads.update',
    'crm.companies.read',
    'crm.companies.create',
    'crm.contacts.read',
    'crm.contacts.create',
    'crm.activities.read',
    'crm.activities.create'
  )
ON CONFLICT DO NOTHING;

-- MANAGER: all current CRM operations + staff directory read
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.key = 'MANAGER'
  AND p.key IN (
    'crm.leads.read',
    'crm.leads.create',
    'crm.leads.update',
    'crm.companies.read',
    'crm.companies.create',
    'crm.contacts.read',
    'crm.contacts.create',
    'crm.activities.read',
    'crm.activities.create',
    'staff.users.read'
  )
ON CONFLICT DO NOTHING;

-- ADMIN: every permission
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.key = 'ADMIN'
ON CONFLICT DO NOTHING;
