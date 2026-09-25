# Client authentication (P6)

This is the client identity and access foundation for Super Science and Tech. The Client Portal UI is documented with the portal resources. Password reset and TOTP MFA are separate documents.

Staff authentication remains a separate security domain: [authentication.md](authentication.md).

## Separation

Staff and clients are different principals.

| | Staff | Client |
| --- | --- | --- |
| Identity | `staff_users` | `client_users` |
| Session | `staff_sessions` | `client_sessions` |
| Cookie | `sst_staff_session` | `sst_client_session` |
| Roles | `ADMIN`, `MANAGER`, `SALES`, `STAFF`, `VIEWER` | `CLIENT_ADMIN`, `CLIENT_MEMBER`, `CLIENT_VIEWER` |
| Permissions | `crm.*`, `staff.*` | `portal.*` |
| Membership | `staff_user_organizations` | `client_user_organizations` |
| Middleware | `requireStaffAuth` / `requirePermission` | `requireClientAuth` / `requireClientPermission` |

A staff cookie cannot authenticate a client route. A client cookie cannot authenticate a staff route or CRM route. Logout of one session does not revoke the other.

## Client user

`client_users` fields:

| Field | Notes |
| --- | --- |
| `id` | UUID |
| `email` | Trimmed and lowercased. Unique among client users. |
| `name` | Display name |
| `password_hash` | Argon2id. Same policy as staff (12–128 characters). |
| `status` | `ACTIVE` or `DISABLED` |
| `last_login_at` | Set only after a successful login |
| `created_at` / `updated_at` | `timestamptz` |

Email uniqueness is **global among clients**. Login is email + password, so two client identities cannot share an email. The same email may exist on a staff user; that does not grant either principal the other system’s access.

There is no public registration. Create users locally:

```bash
npm run client:create -- --email you@example.com --password 'a-long-passphrase' --name 'Your Name' --organization-slug org-a --role CLIENT_VIEWER
```

The command requires an existing organization. Default role is `CLIENT_VIEWER`. It does not print the password or hash.

Disabled clients cannot log in. Existing sessions fail authentication. Clients are not physically deleted.

## Client session

Sessions match P5B quality and stay in a separate table.

- Opaque 32-byte token in an HttpOnly cookie
- Database stores HMAC-SHA256 of `client:{token}` with `AUTH_SESSION_SECRET`
- SameSite from `AUTH_COOKIE_SAMESITE`
- Secure required in production
- Absolute TTL from `AUTH_SESSION_TTL_SECONDS`
- `revoked_at` on logout
- `active_organization_id` is server-side session state, not a cookie claim

Cookie name: `sst_client_session` (`AUTH_CLIENT_COOKIE_NAME`). It must differ from `AUTH_COOKIE_NAME`.

## Endpoints

| Method | Path | Auth |
| --- | --- | --- |
| POST | `/api/v1/client/auth/login` | Public. Rate-limited. CSRF/origin. |
| POST | `/api/v1/client/auth/logout` | Public. Revokes the client session if present. |
| GET | `/api/v1/client/auth/me` | Client session |
| POST | `/api/v1/client/auth/organization` | Client session. Membership + ACTIVE org required. |
| GET | `/api/v1/client/profile` | `portal.profile.read` in the active organization |
| GET | `/api/v1/client/organizations` | `portal.organizations.read` in the active organization |
| GET | `/api/v1/client/projects` | `portal.projects.read` |
| GET | `/api/v1/client/projects/:id` | `portal.projects.read` |
| GET | `/api/v1/client/projects/:id/milestones` | `portal.projects.read` |
| GET | `/api/v1/client/documents` | `portal.documents.read` |
| GET | `/api/v1/client/documents/:id` | `portal.documents.read` |
| GET | `/api/v1/client/documents/:id/download` | `portal.documents.read` plus CLIENT + AVAILABLE + organization match |
| GET | `/api/v1/client/messages/conversations` | `portal.messages.read` |
| GET | `/api/v1/client/messages/conversations/:id` | `portal.messages.read` |
| POST | `/api/v1/client/messages/conversations` | `portal.messages.create` |
| POST | `/api/v1/client/messages/conversations/:id/messages` | `portal.messages.create` |

Invalid credentials use the same generic message as staff: `Invalid email or password.` Login rate limit is per IP and per email, same window as staff login.

`GET /client/auth/me` returns safe identity, organization metadata, and the roles/permissions of the **active** organization only. That list is information. The server reloads memberships and grants on every protected request.

## Organization membership

Many-to-many: `client_user_organizations (client_user_id, organization_id, role_id)`.

Role is per membership, not a global client role. A user may be `CLIENT_MEMBER` in one organization and `CLIENT_ADMIN` in another.

If the user has exactly one ACTIVE membership, login selects it. If they have zero or more than one, `activeOrganization` stays null until `POST /client/auth/organization`.

A client can select an organization only when:

1. the client session is valid
2. the organization exists
3. the organization is `ACTIVE`
4. the client has membership

`organizationId` from query strings or unvalidated bodies is ignored. Disabled organizations remain in `/auth/me` metadata with `status: DISABLED` and cannot be selected or used for permissions.

## Roles and permissions

| Role | profile.read | organizations.read | projects.read | documents.read | messages.read | messages.create |
| --- | --- | --- | --- | --- | --- | --- |
| `CLIENT_VIEWER` | ✓ | | ✓ | ✓ | ✓ | |
| `CLIENT_MEMBER` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `CLIENT_ADMIN` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

P7 seeds the project, document, and message permissions. Upload/delete permissions remain reserved. Document download uses `portal.documents.read` only; it does not grant storage write. Resource rules: [client-portal-resources.md](../architecture/client-portal-resources.md). Storage: [file-storage.md](../architecture/file-storage.md).

Staff roles cannot appear in client grants. Client roles cannot appear in staff grants.

## Authorization chain

```
ClientUser
    ↓ sst_client_session
requireClientAuth            → 401 if no valid ACTIVE client session
    ↓ ACTIVE memberships
active organization on session
    ↓ membership role
requireClientPermission(key) → 403 if the permission is missing
    ↓
handler
```

Clients do not receive CRM, staff directory, or organization-administration APIs.

## Logging

Structured events only: `CLIENT_LOGIN_SUCCESS`, `CLIENT_LOGIN_FAILURE`, `CLIENT_LOGOUT`, `CLIENT_AUTHORIZATION_DENIED`, `CLIENT_ORGANIZATION_SELECTED`, `CLIENT_USER_CREATED`, plus document events in [file-storage.md](../architecture/file-storage.md). No passwords, tokens, hashes, storage keys, or secrets.

## Future Client Portal

Portal UI, contracts, and invoices remain later work. Do not reuse staff cookies. Do not treat `/client/auth/me` as a grant.

## Not in this phase

Client Portal UI, client document upload, production bucket deployment, contracts, invoices, support, MFA, password reset, public registration, and durable audit.
