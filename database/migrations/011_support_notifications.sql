-- P13 support and in-app notifications.
-- Organization is the tenant boundary: every ticket belongs to exactly one organization.
-- Support tickets are separate from the P7 client conversations, which stay unchanged.
-- Notifications are in-app records only. No email, SMS, or push delivery exists.
-- No tickets, messages, or notifications are seeded.

INSERT INTO permissions (id, key, description) VALUES
  ('20000000-0000-4000-8000-000000000029', 'support.tickets.read', 'List and read support tickets and their messages'),
  ('20000000-0000-4000-8000-000000000030', 'support.tickets.create', 'Open a support ticket on behalf of an organization'),
  ('20000000-0000-4000-8000-000000000031', 'support.tickets.update', 'Change support ticket status, priority, and category'),
  ('20000000-0000-4000-8000-000000000032', 'support.tickets.assign', 'Assign support tickets to staff in the same organization'),
  ('20000000-0000-4000-8000-000000000033', 'support.tickets.reply', 'Reply to support tickets')
ON CONFLICT (key) DO NOTHING;

-- VIEWER reads; STAFF reads and replies; SALES has no support duties.
-- MANAGER and ADMIN run support operations.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE (r.key = 'VIEWER' AND p.key = 'support.tickets.read')
   OR (r.key = 'STAFF' AND p.key IN ('support.tickets.read', 'support.tickets.reply'))
   OR (r.key IN ('MANAGER', 'ADMIN') AND p.key LIKE 'support.tickets.%')
ON CONFLICT DO NOTHING;

INSERT INTO client_permissions (id, key, description) VALUES
  ('40000000-0000-4000-8000-000000000013', 'portal.support.read', 'Read support tickets for the active organization'),
  ('40000000-0000-4000-8000-000000000014', 'portal.support.create', 'Open support tickets for the active organization'),
  ('40000000-0000-4000-8000-000000000015', 'portal.support.reply', 'Reply to support tickets for the active organization'),
  ('40000000-0000-4000-8000-000000000016', 'portal.support.update', 'Close or reopen support tickets for the active organization')
ON CONFLICT (key) DO NOTHING;

INSERT INTO client_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM client_roles r
CROSS JOIN client_permissions p
WHERE (r.key = 'CLIENT_VIEWER' AND p.key = 'portal.support.read')
   OR (r.key = 'CLIENT_MEMBER' AND p.key IN ('portal.support.read', 'portal.support.create', 'portal.support.reply'))
   OR (r.key = 'CLIENT_ADMIN' AND p.key LIKE 'portal.support.%')
ON CONFLICT DO NOTHING;

-- Ticket numbers reuse the gapless P12 sequence table and its row lock.
ALTER TABLE commercial_number_sequences DROP CONSTRAINT commercial_number_sequences_kind_check;
ALTER TABLE commercial_number_sequences
  ADD CONSTRAINT commercial_number_sequences_kind_check
  CHECK (kind IN ('PROPOSAL', 'CONTRACT', 'INVOICE', 'PAYMENT', 'SUPPORT_TICKET'));

INSERT INTO commercial_number_sequences (kind, prefix) VALUES ('SUPPORT_TICKET', 'SUP')
ON CONFLICT (kind) DO NOTHING;

CREATE TABLE support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  organization_id UUID NOT NULL REFERENCES organizations (id) ON DELETE RESTRICT,
  ticket_number TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'NEW',
  priority TEXT NOT NULL DEFAULT 'NORMAL',
  category TEXT NOT NULL,
  creator_type TEXT NOT NULL,
  created_by_client_user_id UUID REFERENCES client_users (id) ON DELETE SET NULL,
  created_by_staff_user_id UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  assigned_staff_user_id UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  CONSTRAINT support_tickets_ticket_number_key UNIQUE (ticket_number),
  CONSTRAINT support_tickets_id_organization_id_key UNIQUE (id, organization_id),
  CONSTRAINT support_tickets_subject_check CHECK (length(btrim(subject)) BETWEEN 1 AND 200),
  CONSTRAINT support_tickets_status_check CHECK (status IN ('NEW', 'OPEN', 'PENDING', 'RESOLVED', 'CLOSED')),
  CONSTRAINT support_tickets_priority_check CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
  CONSTRAINT support_tickets_category_check CHECK (
    category IN ('GENERAL', 'PROJECT', 'TECHNICAL', 'BILLING', 'ACCESS', 'OTHER')
  ),
  CONSTRAINT support_tickets_creator_type_check CHECK (creator_type IN ('CLIENT', 'STAFF')),
  CONSTRAINT support_tickets_creator_check CHECK (
    (creator_type = 'CLIENT' AND created_by_staff_user_id IS NULL)
    OR (creator_type = 'STAFF' AND created_by_client_user_id IS NULL)
  ),
  CONSTRAINT support_tickets_resolved_check CHECK (status <> 'RESOLVED' OR resolved_at IS NOT NULL),
  CONSTRAINT support_tickets_closed_check CHECK (status <> 'CLOSED' OR closed_at IS NOT NULL)
);

CREATE TRIGGER support_tickets_set_updated_at
BEFORE UPDATE ON support_tickets
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX support_tickets_organization_updated_idx
  ON support_tickets (organization_id, updated_at DESC, id DESC);
CREATE INDEX support_tickets_organization_status_idx ON support_tickets (organization_id, status);
CREATE INDEX support_tickets_assigned_staff_idx ON support_tickets (assigned_staff_user_id, updated_at DESC);
CREATE INDEX support_tickets_created_by_client_idx ON support_tickets (created_by_client_user_id);

CREATE TABLE support_ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  ticket_id UUID NOT NULL REFERENCES support_tickets (id) ON DELETE RESTRICT,
  sender_type TEXT NOT NULL,
  sender_client_user_id UUID REFERENCES client_users (id) ON DELETE SET NULL,
  sender_staff_user_id UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  CONSTRAINT support_ticket_messages_sender_type_check CHECK (sender_type IN ('CLIENT', 'STAFF')),
  CONSTRAINT support_ticket_messages_sender_check CHECK (
    (sender_type = 'CLIENT' AND sender_staff_user_id IS NULL)
    OR (sender_type = 'STAFF' AND sender_client_user_id IS NULL)
  ),
  CONSTRAINT support_ticket_messages_body_check CHECK (length(btrim(body)) BETWEEN 1 AND 10000)
);

CREATE INDEX support_ticket_messages_ticket_created_idx
  ON support_ticket_messages (ticket_id, created_at, id);
CREATE INDEX support_ticket_messages_sender_client_idx
  ON support_ticket_messages (ticket_id, sender_client_user_id)
  WHERE sender_client_user_id IS NOT NULL;

-- One recipient per row, from exactly one identity domain. Staff and client identities never share a column.
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  recipient_type TEXT NOT NULL,
  client_user_id UUID REFERENCES client_users (id) ON DELETE CASCADE,
  staff_user_id UUID REFERENCES staff_users (id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations (id) ON DELETE RESTRICT,
  type TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  support_ticket_id UUID,
  event_key TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  CONSTRAINT notifications_recipient_type_check CHECK (recipient_type IN ('CLIENT', 'STAFF')),
  CONSTRAINT notifications_recipient_check CHECK (
    (recipient_type = 'CLIENT' AND client_user_id IS NOT NULL AND staff_user_id IS NULL)
    OR (recipient_type = 'STAFF' AND staff_user_id IS NOT NULL AND client_user_id IS NULL)
  ),
  CONSTRAINT notifications_type_check CHECK (
    type IN ('SUPPORT_TICKET_CREATED', 'SUPPORT_TICKET_ASSIGNED', 'SUPPORT_TICKET_REPLY', 'SUPPORT_TICKET_STATUS_CHANGED')
  ),
  CONSTRAINT notifications_category_check CHECK (category IN ('SUPPORT')),
  CONSTRAINT notifications_title_check CHECK (length(title) BETWEEN 1 AND 200),
  CONSTRAINT notifications_body_check CHECK (length(body) <= 500),
  CONSTRAINT notifications_ticket_organization_fkey FOREIGN KEY (support_ticket_id, organization_id)
    REFERENCES support_tickets (id, organization_id) ON DELETE RESTRICT
);

-- The same event never notifies the same person twice.
CREATE UNIQUE INDEX notifications_client_event_key
  ON notifications (client_user_id, event_key) WHERE recipient_type = 'CLIENT';
CREATE UNIQUE INDEX notifications_staff_event_key
  ON notifications (staff_user_id, event_key) WHERE recipient_type = 'STAFF';
CREATE INDEX notifications_client_list_idx
  ON notifications (client_user_id, organization_id, created_at DESC, id DESC) WHERE recipient_type = 'CLIENT';
CREATE INDEX notifications_staff_list_idx
  ON notifications (staff_user_id, created_at DESC, id DESC) WHERE recipient_type = 'STAFF';
CREATE INDEX notifications_client_unread_idx
  ON notifications (client_user_id, organization_id) WHERE recipient_type = 'CLIENT' AND read_at IS NULL;
CREATE INDEX notifications_staff_unread_idx
  ON notifications (staff_user_id) WHERE recipient_type = 'STAFF' AND read_at IS NULL;
CREATE INDEX notifications_support_ticket_idx ON notifications (support_ticket_id);

-- Preferences stay in each identity domain. A missing row means the category is enabled.
CREATE TABLE client_notification_preferences (
  client_user_id UUID NOT NULL REFERENCES client_users (id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  in_app_enabled BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (client_user_id, category),
  CONSTRAINT client_notification_preferences_category_check CHECK (category IN ('SUPPORT'))
);

CREATE TABLE staff_notification_preferences (
  staff_user_id UUID NOT NULL REFERENCES staff_users (id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  in_app_enabled BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (staff_user_id, category),
  CONSTRAINT staff_notification_preferences_category_check CHECK (category IN ('SUPPORT'))
);
