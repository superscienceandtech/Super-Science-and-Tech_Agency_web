# Client MFA

Client MFA is TOTP (RFC 6238, SHA-1, 6 digits, 30 second step, ±1 step window). It is separate from staff authentication.

## Data

`client_mfa` stores the pending and enabled secrets as AES-256-GCM ciphertext. The key is `MFA_ENCRYPTION_KEY` when set, otherwise a SHA-256 digest of `AUTH_SESSION_SECRET`. Production should set a dedicated `MFA_ENCRYPTION_KEY` of at least 32 characters.

Recovery codes are stored only as HMAC hashes. Each code can be used once.

The plaintext secret and recovery codes are returned once, over the authenticated API, and are not written to the audit log.

## Setup

Authenticated routes:

- `GET /api/v1/client/auth/mfa` returns `{ enabled }` only
- `POST /api/v1/client/auth/mfa/setup` starts a 10 minute pending secret and returns `manualKey` plus an `otpauth` URL
- `POST /api/v1/client/auth/mfa/enable` confirms a TOTP code and returns recovery codes once
- `POST /api/v1/client/auth/mfa/disable` requires a current TOTP or unused recovery code

The portal page is `/portal/security`.

## Login

1. Password is verified as before.
2. If MFA is enabled, no client session cookie is set.
3. A 5 minute HttpOnly `sst_client_mfa` challenge cookie is set.
4. `POST /api/v1/client/auth/mfa/verify` with `{ code }` accepts a TOTP code or a recovery code.
5. Only then is `sst_client_session` issued.

A staff cookie cannot complete this challenge.
