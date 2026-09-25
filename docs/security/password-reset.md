# Client password reset

Password reset is a client-only flow. It does not change staff passwords.

## Endpoints

| Method | Path | Behavior |
| --- | --- | --- |
| POST | `/api/v1/client/auth/password-reset/request` | Body `{ email }`. Always returns the same accepted message. |
| POST | `/api/v1/client/auth/password-reset/confirm` | Body `{ token, password }`. Generic error when the token is missing, expired, or already used. |

Request handling is rate limited. Unknown and known emails return the same JSON. A token is created only for an active client user.

## Token

- 32 random bytes, base64url
- Stored only as an HMAC hash (`client-reset:` prefix with `AUTH_SESSION_SECRET`)
- Expires after 30 minutes
- Single use
- Not written to API responses, audit metadata, or production logs

## Confirmation

A valid confirmation sets a new Argon2id password (12–128 characters), sets `password_changed_at`, marks the token used, and revokes every client session for that user.

## Delivery

| Environment | Behavior |
| --- | --- |
| development | Writes the link material to `.local/password-reset-outbox.jsonl` (gitignored). |
| test | Captures the token in process memory for tests. |
| production | Does not log the token. Email is not sent until `SMTP_HOST` and related settings are wired to a provider. |

No production email provider is deployed.
