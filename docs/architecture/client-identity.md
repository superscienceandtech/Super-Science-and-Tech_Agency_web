# Client identity (P6)

Staff identity is not client identity.

```
STAFF                              CLIENT
StaffUser                          ClientUser
    ↓                                  ↓
StaffSession                       ClientSession
    ↓                                  ↓
Staff RBAC                         Client RBAC
    ↓                                  ↓
staff_user_organizations           client_user_organizations
    ↓                                  ↓
Internal CRM                       Future Client Portal
```

P5C answers what a **staff** user can do.

P5E answers which organization **staff** can see in CRM.

P6 answers who a **client** is, which organizations they belong to, and which portal permissions they have in the active organization.

## RBAC is not membership

A client role does not create organization access. Membership does.

An organization membership does not create CRM staff access. Staff RBAC and `staff_user_organizations` do.

`CLIENT_ADMIN` is not `ADMIN`. It cannot assign staff roles, read leads, or manage staff users.

## `/auth/me` is not a grant

`GET /api/v1/client/auth/me` may include organizations, roles, and permissions. Frontends may hide buttons from that list. Every protected request still:

1. reads the client session cookie
2. loads ACTIVE memberships from the database
3. uses the session’s `active_organization_id` only if it is still a valid ACTIVE membership
4. loads permissions for that membership’s role

Query parameters and request bodies cannot expand that scope.

## Email decision

Client emails are unique across `client_users`. Login is a single identity, not “email plus organization.” Multi-organization access is membership on one client user.

## Why a client cannot use staff systems

The client authenticator looks only at `sst_client_session` and `client_sessions`. Staff routes look only at `sst_staff_session` and `staff_sessions`. Token hashes are prefixed (`client:{token}`) so a copied token value is not a staff session even if the HMAC secret is shared.

## Extension path

Future portal resources should authorize with client identity + active organization + client permission. They should expose a client-safe projection, not staff CRM repositories. See [client-authentication.md](../security/client-authentication.md) and [data-ownership.md](data-ownership.md).
