-- P14 analytics and reporting.
-- Analytics is read-only: no tables are created and no business rows are changed or seeded.
-- Organization membership stays the tenant boundary; these permissions never widen it.

INSERT INTO permissions (id, key, description) VALUES
  ('20000000-0000-4000-8000-000000000034', 'analytics.dashboard.read', 'Read the analytics dashboard for accessible records'),
  ('20000000-0000-4000-8000-000000000035', 'analytics.crm.read', 'Read CRM analytics and export the CRM report'),
  ('20000000-0000-4000-8000-000000000036', 'analytics.projects.read', 'Read project analytics and export the project report'),
  ('20000000-0000-4000-8000-000000000037', 'analytics.support.read', 'Read support analytics and export the support report'),
  ('20000000-0000-4000-8000-000000000038', 'analytics.commercial.read', 'Read commercial analytics and export the commercial report')
ON CONFLICT (key) DO NOTHING;

-- VIEWER gets no analytics. STAFF reads the dashboard; each dashboard section still needs the matching
-- domain read permission. SALES adds CRM analytics. MANAGER and ADMIN read every analytics area.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE (r.key = 'STAFF' AND p.key = 'analytics.dashboard.read')
   OR (r.key = 'SALES' AND p.key IN ('analytics.dashboard.read', 'analytics.crm.read'))
   OR (r.key IN ('MANAGER', 'ADMIN') AND p.key LIKE 'analytics.%')
ON CONFLICT DO NOTHING;

INSERT INTO client_permissions (id, key, description) VALUES
  ('40000000-0000-4000-8000-000000000017', 'portal.analytics.read', 'Read the analytics summary for the active organization')
ON CONFLICT (key) DO NOTHING;

INSERT INTO client_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM client_roles r
CROSS JOIN client_permissions p
WHERE r.key IN ('CLIENT_VIEWER', 'CLIENT_MEMBER', 'CLIENT_ADMIN')
  AND p.key = 'portal.analytics.read'
ON CONFLICT DO NOTHING;

-- Period metrics filter on organization plus a creation or event timestamp.
-- Existing indexes cover organization + status and organization + updated_at, not these time columns.
CREATE INDEX leads_organization_created_idx ON leads (organization_id, created_at);
CREATE INDEX support_tickets_organization_created_idx ON support_tickets (organization_id, created_at);
CREATE INDEX support_tickets_organization_resolved_idx
  ON support_tickets (organization_id, resolved_at) WHERE resolved_at IS NOT NULL;
CREATE INDEX invoices_organization_issued_idx
  ON invoices (organization_id, issued_at) WHERE issued_at IS NOT NULL;
CREATE INDEX payments_organization_paid_idx
  ON payments (organization_id, paid_at) WHERE paid_at IS NOT NULL;
