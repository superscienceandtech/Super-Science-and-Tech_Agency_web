-- P9.1 client portal hardening. No customer rows are seeded.

ALTER TABLE client_users
  ADD COLUMN password_changed_at TIMESTAMPTZ;

INSERT INTO client_permissions (id, key, description) VALUES
  ('40000000-0000-4000-8000-000000000007', 'portal.documents.upload', 'Upload a client-visible document for the active organization')
ON CONFLICT (key) DO NOTHING;

INSERT INTO client_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM client_roles r
CROSS JOIN client_permissions p
WHERE r.key IN ('CLIENT_MEMBER', 'CLIENT_ADMIN')
  AND p.key = 'portal.documents.upload'
ON CONFLICT DO NOTHING;

CREATE TABLE client_password_resets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_user_id UUID NOT NULL REFERENCES client_users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  CONSTRAINT client_password_resets_token_hash_key UNIQUE (token_hash)
);

CREATE INDEX client_password_resets_client_user_id_idx ON client_password_resets (client_user_id);

CREATE TABLE client_mfa (
  client_user_id UUID PRIMARY KEY REFERENCES client_users (id) ON DELETE CASCADE,
  pending_secret_ciphertext TEXT,
  pending_created_at TIMESTAMPTZ,
  enabled_secret_ciphertext TEXT,
  enabled_at TIMESTAMPTZ
);

CREATE TABLE client_mfa_recovery_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_user_id UUID NOT NULL REFERENCES client_users (id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at TIMESTAMPTZ
);

CREATE INDEX client_mfa_recovery_codes_client_user_id_idx
  ON client_mfa_recovery_codes (client_user_id);

CREATE TABLE client_mfa_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_user_id UUID NOT NULL REFERENCES client_users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  CONSTRAINT client_mfa_challenges_token_hash_key UNIQUE (token_hash)
);

CREATE INDEX client_mfa_challenges_expires_at_idx ON client_mfa_challenges (expires_at);

CREATE TABLE security_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_type TEXT NOT NULL,
  actor_id UUID,
  organization_id UUID,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id TEXT,
  outcome TEXT NOT NULL,
  request_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT security_audit_events_actor_type_check CHECK (actor_type IN ('CLIENT', 'STAFF', 'SYSTEM')),
  CONSTRAINT security_audit_events_outcome_check CHECK (outcome IN ('SUCCESS', 'FAILURE'))
);

CREATE INDEX security_audit_events_occurred_at_idx ON security_audit_events (occurred_at DESC);
CREATE INDEX security_audit_events_actor_idx ON security_audit_events (actor_type, actor_id);
CREATE INDEX security_audit_events_organization_id_idx ON security_audit_events (organization_id);
CREATE INDEX security_audit_events_action_idx ON security_audit_events (action);
CREATE INDEX security_audit_events_resource_idx ON security_audit_events (resource_type, resource_id);
