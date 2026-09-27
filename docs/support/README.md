# Support and notifications: user guide

Support tickets let a client organization and its agency talk about a specific problem, with a status,
priority and category. Notifications tell people in the app that something happened. **Everything is
in-app.** Nothing is emailed, texted or pushed, and pages do not refresh on their own. The unread count
updates when you move to another page.

## Clients (portal)

| Page | What you can do | Who |
| --- | --- | --- |
| `/portal/support` | Browse this organization's tickets (number, subject, status, priority, category, last update) and filter by status | viewer, member, admin |
| `/portal/support/new` | Open a ticket with a subject, category, priority (low, normal or high) and first message | member, admin |
| `/portal/support/SUP-000001` | Read the conversation and reply | read: everyone; reply: member, admin |
| same page | Close the ticket, or reopen it after it was resolved | admin |
| `/portal/notifications` | See notifications, mark one or all as read, turn support notifications off or on | everyone |

Notes:

- Tickets belong to the organization, not the person. Everyone in the organization who can view
  support sees every ticket and reply.
- Agency replies appear as "Support team".
- A closed ticket cannot receive replies. Open a new ticket instead.
- Do not put passwords or card numbers in a ticket.

Status names shown to clients:

| Status | Client label |
| --- | --- |
| NEW | Received |
| OPEN | In progress |
| PENDING | Waiting on you |
| RESOLVED | Resolved |
| CLOSED | Closed |

## Staff (workspace)

| Page | What you can do | Permission |
| --- | --- | --- |
| `/staff/support` | Queue for your organizations, with filters for status, priority, category, assignee (me or unassigned), organization and search | `support.tickets.read` |
| `/staff/support/new` | Open a ticket for one of your organizations; its clients are notified | `support.tickets.create` |
| `/staff/support/:id` | Read the conversation and reply | read / `support.tickets.reply` |
| same page | Change status, priority and category | `support.tickets.update` |
| same page | Assign to an eligible colleague, or unassign | `support.tickets.assign` |
| `/staff/notifications` | Your notifications and preferences | any staff session |

Only organizations you are a member of appear, whatever your role. The status buttons on a ticket
come from the server, so you only see the moves that are allowed right now.

## Who gets notified

- **Client opens a ticket:** managers and admins in that organization (triage).
- **Reply from a client:** the assignee, or triage if nobody is assigned. Other client participants are also notified.
- **Reply from staff:** the client participants, and the assignee if it is someone else.
- **Assignment:** the new assignee.
- **Status change:** client participants, and the responsible staff member.

People who are disabled, outside the organization, or have turned support notifications off are
skipped. You are never notified about your own action.

## Operations

- Apply migration `011_support_notifications.sql` with the normal migration command (`npm run db:migrate`
  from the repository root). It adds the permissions and role grants, so existing users pick them up on their next request.
- Set the client write rate limit through the `supportWriteRateMax` option of `createApp` (default 30
  per 15 minutes per IP and path).

## Not included

Email, SMS or push delivery, real-time updates, internal staff notes, attachments on tickets, SLAs and
reporting are not part of P13.
