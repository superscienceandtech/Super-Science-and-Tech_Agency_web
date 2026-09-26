-- P11 CRM operations hardening.
-- Existing leads stay unassigned unless owner_id already points at a real staff user.
-- No owners, organizations, or activity actors are invented.

INSERT INTO permissions (id, key, description) VALUES
  ('20000000-0000-4000-8000-000000000012', 'crm.leads.assign', 'Assign or unassign the staff owner of a lead')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.key IN ('SALES', 'MANAGER', 'ADMIN')
  AND p.key = 'crm.leads.assign'
ON CONFLICT DO NOTHING;

-- owner_id existed since P4 without a foreign key. Values that do not reference a staff user are cleared.
UPDATE leads
SET owner_id = NULL
WHERE owner_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM staff_users su WHERE su.id = leads.owner_id);

ALTER TABLE leads
  ADD CONSTRAINT leads_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES staff_users (id) ON DELETE SET NULL;

CREATE INDEX leads_owner_id_idx ON leads (owner_id);
CREATE INDEX leads_created_at_id_idx ON leads (created_at DESC, id DESC);
CREATE INDEX companies_created_at_id_idx ON companies (created_at DESC, id DESC);
CREATE INDEX contacts_created_at_id_idx ON contacts (created_at DESC, id DESC);

-- Activity actor is derived from the authenticated staff session. Historical rows keep a NULL actor.
ALTER TABLE activities
  ADD COLUMN actor_staff_user_id UUID REFERENCES staff_users (id) ON DELETE SET NULL;

CREATE INDEX activities_actor_staff_user_id_idx ON activities (actor_staff_user_id);
CREATE INDEX activities_created_at_id_idx ON activities (created_at DESC, id DESC);
