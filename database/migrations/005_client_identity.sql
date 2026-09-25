-- P6 client identity. Separate from staff_users, staff_sessions, roles, and staff_user_organizations.
-- No client users or organization assignments are seeded.

CREATE TABLE client_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL,
  last_login_at TIMESTAMPTZ,
  CONSTRAINT client_users_email_key UNIQUE (email),
  CONSTRAINT client_users_status_check CHECK (status IN ('ACTIVE', 'DISABLED'))
);

CREATE TRIGGER client_users_set_updated_at
BEFORE UPDATE ON client_users
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE client_roles (
  id UUID PRIMARY KEY,
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT client_roles_key_key UNIQUE (key)
);

CREATE TABLE client_permissions (
  id UUID PRIMARY KEY,
  key TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT client_permissions_key_key UNIQUE (key)
);

CREATE TABLE client_role_permissions (
  role_id UUID NOT NULL REFERENCES client_roles (id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES client_permissions (id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE client_user_organizations (
  client_user_id UUID NOT NULL REFERENCES client_users (id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES client_roles (id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (client_user_id, organization_id)
);

CREATE INDEX client_user_organizations_organization_id_idx
  ON client_user_organizations (organization_id);
CREATE INDEX client_user_organizations_role_id_idx
  ON client_user_organizations (role_id);

CREATE TABLE client_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_user_id UUID NOT NULL REFERENCES client_users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  active_organization_id UUID REFERENCES organizations (id) ON DELETE SET NULL,
  CONSTRAINT client_sessions_token_hash_key UNIQUE (token_hash)
);

CREATE INDEX client_sessions_client_user_id_idx ON client_sessions (client_user_id);
CREATE INDEX client_sessions_expires_at_idx ON client_sessions (expires_at);
CREATE INDEX client_sessions_active_organization_id_idx ON client_sessions (active_organization_id);

INSERT INTO client_roles (id, key, name, description) VALUES
  ('30000000-0000-4000-8000-000000000001', 'CLIENT_ADMIN', 'Client admin', 'Organization administrator for a future Client Portal.'),
  ('30000000-0000-4000-8000-000000000002', 'CLIENT_MEMBER', 'Client member', 'Standard organization member for a future Client Portal.'),
  ('30000000-0000-4000-8000-000000000003', 'CLIENT_VIEWER', 'Client viewer', 'Read-only organization member for a future Client Portal.')
ON CONFLICT (key) DO NOTHING;

INSERT INTO client_permissions (id, key, description) VALUES
  ('40000000-0000-4000-8000-000000000001', 'portal.profile.read', 'Read the authenticated client profile'),
  ('40000000-0000-4000-8000-000000000002', 'portal.organizations.read', 'Read the client organization memberships')
ON CONFLICT (key) DO NOTHING;

INSERT INTO client_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM client_roles r
CROSS JOIN client_permissions p
WHERE r.key = 'CLIENT_VIEWER'
  AND p.key = 'portal.profile.read'
ON CONFLICT DO NOTHING;

INSERT INTO client_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM client_roles r
CROSS JOIN client_permissions p
WHERE r.key IN ('CLIENT_MEMBER', 'CLIENT_ADMIN')
  AND p.key IN ('portal.profile.read', 'portal.organizations.read')
ON CONFLICT DO NOTHING;
