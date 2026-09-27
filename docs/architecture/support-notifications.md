# Support tickets and in-app notifications (P13)

P13 adds two backend-owned subsystems:

- **Support tickets**: a client or staff member opens a ticket for one organization, both sides reply,
  and staff triage, assign and move it through a fixed lifecycle.
- **In-app notifications**: the server records a notification row for each eligible recipient when a
  support event happens. Users read them in the portal or staff workspace.

Delivery is **in-app only**. There is no email, SMS, push, WebSocket or polling. The unread count is
fetched when the user navigates or after a read action.

Support is a separate domain from the existing client conversations (`client_conversations`,
`/api/v1/client/messages/...`). Those tables, routes and screens are unchanged.

## Data model (`database/migrations/011_support_notifications.sql`)

| Table | Purpose |
| --- | --- |
| `support_tickets` | One row per ticket. `organization_id` (RESTRICT), `ticket_number` (`SUP-000001`, unique), subject, status, priority, category, creator (client *or* staff, enforced by CHECK), optional assignee, `last_message_at`, `resolved_at`, `closed_at`. |
| `support_ticket_messages` | Append-only thread. `ticket_id` (RESTRICT), sender type plus a client *or* staff sender id (CHECK), body 1–10,000 characters. |
| `notifications` | One row per recipient. `recipient_type` with exactly one of `client_user_id` / `staff_user_id`, `organization_id`, type, category, title, body, optional ticket, `event_key`, `read_at`. |
| `client_notification_preferences`, `staff_notification_preferences` | Per-user, per-category in-app switch. Separate tables so the two identities never share rows. |

Design choices:

- Business records use `ON DELETE RESTRICT`. Sender, creator and assignee references use
  `SET NULL`, so removing a user never deletes ticket history. Notification rows and preferences are
  personal and cascade with their user.
- `notifications (support_ticket_id, organization_id)` is a composite foreign key to
  `support_tickets (id, organization_id)`, so a notification cannot point at another organization's ticket.
- Unique partial indexes on `(client_user_id, event_key)` and `(staff_user_id, event_key)` make
  notification creation idempotent.
- Ticket numbers use the P12 `commercial_number_sequences` row-locked counter with the new kind
  `SUPPORT_TICKET` (prefix `SUP`), so concurrent creates never collide.
- There are no internal notes on tickets. Every message is visible to the client organization.

Indexes cover the list paths: `(organization_id, updated_at DESC, id DESC)`, `(organization_id, status)`,
`(assigned_staff_user_id, updated_at DESC)`, messages by `(ticket_id, created_at, id)`, and
notifications by recipient plus `created_at` with partial unread indexes.

## Lifecycle

```
NEW ──► OPEN ──► PENDING ──► OPEN
 │        │  └──► RESOLVED ──► OPEN
 │        │            │
 └────────┴────────────┴──► CLOSED   (terminal)
```

- The table lives only in `server/src/support/transitions.ts`. Every change outside it returns 409.
- Staff with `support.tickets.update` may make any listed transition.
- Clients with `portal.support.update` may close any ticket that is not closed, and reopen a RESOLVED one.
- Replies drive two automatic transitions, applied through the same table: the first staff reply moves
  NEW to OPEN, and a client reply moves PENDING or RESOLVED back to OPEN.
- Closed tickets reject replies, priority, category and assignment changes. A follow-up is a new ticket.
- Every ticket response carries `allowedStatuses`, computed on the server for the caller. The UI renders
  exactly those buttons and holds no copy of the rules.

## Request flow

Every mutation runs in one transaction (`withTransaction`) and locks the ticket row with `FOR UPDATE`:

1. Resolve the scope from the session (client: active organization; staff: ACTIVE memberships in ACTIVE organizations).
2. Lock the ticket inside that scope. A ticket outside the scope looks like a missing ticket (404).
3. Validate the transition or assignee.
4. Write the ticket or message change.
5. Write the `security_audit_events` row(s).
6. Create the notifications.

If any step fails, including the audit insert, everything rolls back and the API returns an error. Tests
force an audit failure and check that tickets, messages, status, assignment, notifications and the number
counter are unchanged.

## Notification recipients (`server/src/support/supportNotifications.ts`)

Recipients are recomputed inside the transaction from the database. The request never supplies them.
Every recipient must be ACTIVE, be a member of the ticket's ACTIVE organization, and hold a
support-read permission through their role (`support.tickets.read` for staff, `portal.support.read` for clients).
The actor is never notified about their own action. Users who turned the SUPPORT category off receive nothing.

| Event | Client recipients | Staff recipients |
| --- | --- | --- |
| Client opens a ticket | none | triage staff: members with `support.tickets.assign` |
| Staff opens a ticket | every eligible client in the organization | none |
| Reply | client participants (the opener and anyone who replied) | client reply: the assignee, or triage staff if unassigned; staff reply: the assignee |
| Assignment | none | the new assignee |
| Status change | client participants | client change: the assignee, or triage staff; staff change: the assignee |

Notification text contains the ticket number, subject and organization name (staff only). It never
contains message bodies, staff names shown to clients, or data from another organization.

## Code map

| Area | Files |
| --- | --- |
| Support domain | `server/src/support/*` (types, transitions, validation, repository, DTOs, audit, notifications, staff and client services) |
| Notifications | `server/src/notifications/*` (type registry, creation service, owner-scoped repository, inbox service, validation) |
| HTTP | `server/src/controllers/{supportController,clientSupportController,notificationController}.ts`, `server/src/routes/support.ts` |
| Portal UI | `src/portal/support/*`, `src/portal/notifications/*`, `src/portal/pages/support/*`, `src/portal/pages/NotificationsPage.tsx` |
| Staff UI | `src/staff/support/*`, `src/staff/notifications/*`, `src/staff/pages/support/*`, `src/staff/pages/NotificationsPage.tsx` |
| Shared labels | `src/lib/supportFormat.ts` (labels only, no rules) |

## Performance

- Every list is paginated on the server (tickets 20 by default and at most 100; messages at most 200;
  notifications at most 50). Filters and search run in SQL with bound parameters. `ILIKE ... ESCAPE`
  treats `%` and `_` in the search text as literal characters.
- Ticket lists load organization, creator, assignee and message count in one query (joins plus a
  correlated count), so there are no per-row queries.
- Notification fan-out is a single `INSERT ... SELECT FROM unnest(...)` per audience, with the
  preference filter in SQL.
