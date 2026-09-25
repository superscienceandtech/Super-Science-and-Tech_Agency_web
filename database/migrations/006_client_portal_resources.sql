-- P7 client portal resources. Organization-owned projections, not CRM tables.
-- No project, document, or conversation rows are seeded.

INSERT INTO client_permissions (id, key, description) VALUES
  ('40000000-0000-4000-8000-000000000003', 'portal.projects.read', 'Read client-visible projects and milestones'),
  ('40000000-0000-4000-8000-000000000004', 'portal.documents.read', 'Read client-visible document metadata'),
  ('40000000-0000-4000-8000-000000000005', 'portal.messages.read', 'Read organization conversations and messages'),
  ('40000000-0000-4000-8000-000000000006', 'portal.messages.create', 'Create conversations and messages')
ON CONFLICT (key) DO NOTHING;

INSERT INTO client_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM client_roles r
CROSS JOIN client_permissions p
WHERE r.key IN ('CLIENT_VIEWER', 'CLIENT_MEMBER', 'CLIENT_ADMIN')
  AND p.key IN ('portal.projects.read', 'portal.documents.read', 'portal.messages.read')
ON CONFLICT DO NOTHING;

INSERT INTO client_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM client_roles r
CROSS JOIN client_permissions p
WHERE r.key IN ('CLIENT_MEMBER', 'CLIENT_ADMIN')
  AND p.key = 'portal.messages.create'
ON CONFLICT DO NOTHING;

CREATE TABLE projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  organization_id UUID NOT NULL REFERENCES organizations (id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  CONSTRAINT projects_status_check CHECK (status IN ('PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED')),
  CONSTRAINT projects_organization_slug_key UNIQUE (organization_id, slug)
);

CREATE TRIGGER projects_set_updated_at
BEFORE UPDATE ON projects
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX projects_organization_id_updated_at_idx ON projects (organization_id, updated_at DESC);

CREATE TABLE project_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  project_id UUID NOT NULL REFERENCES projects (id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  position INTEGER NOT NULL,
  due_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  CONSTRAINT project_milestones_status_check CHECK (status IN ('PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED')),
  CONSTRAINT project_milestones_project_position_key UNIQUE (project_id, position)
);

CREATE TRIGGER project_milestones_set_updated_at
BEFORE UPDATE ON project_milestones
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX project_milestones_project_id_idx ON project_milestones (project_id);

CREATE TABLE client_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  organization_id UUID NOT NULL REFERENCES organizations (id) ON DELETE RESTRICT,
  project_id UUID REFERENCES projects (id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  mime_type TEXT,
  size_bytes BIGINT,
  storage_key TEXT,
  visibility TEXT NOT NULL,
  status TEXT NOT NULL,
  CONSTRAINT client_documents_visibility_check CHECK (visibility IN ('INTERNAL', 'CLIENT')),
  CONSTRAINT client_documents_status_check CHECK (status IN ('AVAILABLE', 'WITHDRAWN'))
);

CREATE TRIGGER client_documents_set_updated_at
BEFORE UPDATE ON client_documents
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX client_documents_organization_id_created_at_idx
  ON client_documents (organization_id, created_at DESC);
CREATE INDEX client_documents_project_id_idx ON client_documents (project_id);
CREATE INDEX client_documents_visibility_idx ON client_documents (organization_id, visibility, status);

CREATE TABLE client_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  organization_id UUID NOT NULL REFERENCES organizations (id) ON DELETE RESTRICT,
  subject TEXT NOT NULL,
  status TEXT NOT NULL,
  CONSTRAINT client_conversations_status_check CHECK (status IN ('OPEN', 'CLOSED'))
);

CREATE TRIGGER client_conversations_set_updated_at
BEFORE UPDATE ON client_conversations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX client_conversations_organization_id_updated_at_idx
  ON client_conversations (organization_id, updated_at DESC);

CREATE TABLE client_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  conversation_id UUID NOT NULL REFERENCES client_conversations (id) ON DELETE RESTRICT,
  sender_type TEXT NOT NULL,
  sender_id UUID NOT NULL,
  body TEXT NOT NULL,
  CONSTRAINT client_messages_sender_type_check CHECK (sender_type IN ('CLIENT', 'STAFF'))
);

CREATE INDEX client_messages_conversation_id_created_at_idx
  ON client_messages (conversation_id, created_at ASC);
