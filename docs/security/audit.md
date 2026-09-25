# Security audit log

`security_audit_events` is the durable audit record for security-relevant actions. It is not an analytics product and is not exposed to client portal users.

## Columns

`id`, `occurred_at`, `actor_type` (`CLIENT`, `STAFF`, `SYSTEM`), `actor_id`, `organization_id`, `action`, `resource_type`, `resource_id`, `outcome` (`SUCCESS`, `FAILURE`), `request_id`, `metadata`.

Indexes cover time, actor, organization, action, and resource.

## Events

Authentication: `CLIENT_LOGIN_SUCCESS`, `CLIENT_LOGIN_FAILURE`, `CLIENT_LOGOUT`, `CLIENT_PASSWORD_RESET_REQUESTED`, `CLIENT_PASSWORD_RESET_COMPLETED`, `CLIENT_MFA_ENABLED`, `CLIENT_MFA_DISABLED`, `CLIENT_MFA_FAILURE`, `STAFF_LOGIN_SUCCESS`, `STAFF_LOGIN_FAILURE`, `STAFF_LOGOUT`.

Organization: `CLIENT_ORGANIZATION_SWITCH`.

Documents: `CLIENT_DOCUMENT_UPLOADED`, `CLIENT_DOCUMENT_DOWNLOADED`.

Messages: `CLIENT_CONVERSATION_CREATED`, `CLIENT_MESSAGE_CREATED`.

Metadata keys or values that look like passwords, tokens, secrets, cookies, storage keys, or credentials are dropped before insert.

## Failure behavior

If the audit insert fails, the request fails with `503 AUDIT_UNAVAILABLE`. Security-critical events are not dropped silently.

## Retention

Keep audit rows for at least 365 days in production, then archive or delete them under an operator-controlled job. This repository does not run that job and does not ship an audit browser.
