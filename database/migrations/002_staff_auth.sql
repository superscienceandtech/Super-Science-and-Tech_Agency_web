-- P5B staff authentication. Identifiers are UUID. Timestamps are timestamptz.
-- password_hash stores an Argon2id hash. session token_hash stores HMAC-SHA256 of the cookie token.

CREATE TABLE staff_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL,
  last_login_at TIMESTAMPTZ,
  CONSTRAINT staff_users_email_key UNIQUE (email),
  CONSTRAINT staff_users_status_check CHECK (status IN ('ACTIVE', 'DISABLED'))
);

CREATE TRIGGER staff_users_set_updated_at
BEFORE UPDATE ON staff_users
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE staff_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_user_id UUID NOT NULL REFERENCES staff_users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  CONSTRAINT staff_sessions_token_hash_key UNIQUE (token_hash)
);

CREATE INDEX staff_sessions_staff_user_id_idx ON staff_sessions (staff_user_id);
CREATE INDEX staff_sessions_expires_at_idx ON staff_sessions (expires_at);
