# Admin MFA (FR-ADM-001 AC-09/10)

## Configuration and compatibility

`prod` or `production` profile always requires MFA for Admin. Other environments can require it with `app.security.admin-mfa-required=true` (`APP_SECURITY_ADMIN_MFA_REQUIRED=true`). Student/Teacher login and development Admin login remain unchanged. Production startup fails when the dedicated encryption key is absent/invalid; it never disables MFA automatically.

Supply `MFA_ENCRYPTION_KEY` as Base64 encoding of a separate random 32-byte AES key using the deployment secret store. Do not reuse JWT/OTP keys. All instances must retain the same key across restarts. Losing/changing it without re-encryption makes enrolled factors unavailable. Do not print, log or commit the key, TOTP seeds, challenge tokens, recovery codes or auth tokens. Initial recovery codes are displayed once after enrollment; there is no password-only MFA reset API.

## API

All endpoints use `ApiResponse` / `ApiErrorResponse`; sensitive responses set `Cache-Control: no-store`.

| POST route under `/api/v1/auth/admin/mfa` | Request | Result |
|---|---|---|
| `/challenge` | Existing login payload (`usernameOrEmail`, `password`, `rememberMe`, optional `identityType`) | `{challengeToken, expiresAt, enrollmentRequired}`. Password verified with existing account lockout. No JWT/refresh cookie. |
| `/enrollment` | `{challengeToken}` | `{secret, provisioningUri, expiresAt}` only for password-verified initial enrollment or factor change. |
| `/verify` | `{challengeToken, code}` | `{authentication: <existing AuthResult>, recoveryCodes: []}` plus existing HttpOnly refresh cookie. Initial enrollment/change returns ten recovery codes once. |
| `/recovery` | `{challengeToken, code}` where code is a recovery code | Same authenticated result; code consumed atomically, only for an existing factor. |
| `/change` | Bearer Admin session, `{currentPassword, code}` (current TOTP or recovery) | A restricted replacement enrollment challenge; current factor remains valid until replacement confirmation. Confirmation revokes previous sessions, old challenges and recovery codes. |

Production `/api/v1/auth/login` validates credentials then returns `403 MFA_REQUIRED` for Admin; it never issues a session. The client must initiate `/challenge` and complete `/verify` or `/recovery`. Existing production Admin access/refresh sessions with no persisted `mfa_verified_at` are rejected. External JWT integration must provide trusted `amr` containing `mfa` or `totp`; internal JWTs are checked against the persisted session on each request.

## State and security contract

- Challenge is a random 256-bit opaque token; only SHA-256 hash is stored. It expires at exactly five minutes, allows at most five failed verifications and grants no application authorization. Creating a new challenge invalidates previous ones for the account.
- A separate factor-level counter locks MFA verification for 15 minutes after five failures even across newly issued challenges. Account password failures continue using the existing auth counter/lockout. Password reset/change invalidates outstanding password-verified challenges.
- TOTP: RFC 6238 SHA-1, six digits, 30 seconds, previous/current/next step allowed. Last accepted step persists; the same or older step is rejected. Account-first row locking serializes verification and factor change.
- TOTP seeds are AES-256-GCM encrypted with account UUID as authenticated context. Pending enrollment seeds are encrypted too; only the restricted enrollment API reveals the seed. Recovery codes have 256-bit entropy, are stored hashed and consumed once.
- Enrollment, recovery use, TOTP step update, challenge consumption, session issuance and success audit commit atomically. Failed verification counters/audit persist without issuing auth tokens. MFA unavailable or internal failures do not produce a successful session.
- The migration adds a nullable session marker and three private tables with UUID keys, FK indexes, UTC timestamps and RLS. Both Flyway tracks contain the identical additive migration; existing sessions stay unverified.
- Bootstrap enrollment still requires the configured Admin password. Production operators must enroll before using privileged APIs. Keep recovery codes offline; there is intentionally no password-only bypass.

## Verification

`TotpCodesTest` checks RFC vectors, window boundaries/replay and secret shape; `AdminMfaCryptoTest` checks authenticated randomized account-bound encryption; `AdminMfaPolicyTest` checks production enforcement/dev compatibility. `AdminMfaIntegrationTest` uses isolated PostgreSQL, real transactions/auth sessions and a deterministic clock for enrollment/login, legacy session rejection, challenge expiry/replay, cross-challenge throttling, recovery and factor replacement. Run on both migration tracks with the existing isolated snapshot runner. No real production secret is required by these tests.
