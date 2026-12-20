# Authentication & Authorization (Stage 4.1)

## Endpoints

All routes are mounted under `/api/v1/auth`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/api/v1/auth/register` | none | Create a user (role forced to `CUSTOMER`). |
| POST | `/api/v1/auth/login` | none | Verify credentials; return access token in JSON and refresh token in an HttpOnly cookie. |
| POST | `/api/v1/auth/refresh` | refresh cookie | Rotate the refresh token; return a new access token in JSON. |
| POST | `/api/v1/auth/logout` | access token (Bearer) + refresh cookie | Revoke the current session family only. |
| POST | `/api/v1/auth/logout-all` | access token (Bearer) | Revoke every active refresh token of the user. |
| GET | `/api/v1/auth/me` | access token (Bearer) | Return the authenticated user (id, email, name, role). |

Future admin endpoints must use the `requireRole("ADMIN")` middleware.

## Registration rules

- Email is trimmed and lowercased before validation and storage.
- Duplicate emails (case-insensitive) are rejected with `409 EMAIL_TAKEN`; the database also enforces uniqueness via the `users_email_lower_key` index.
- Password must be at least 8 characters and contain an uppercase letter, a lowercase letter, a digit, and a symbol; it must not exceed 72 UTF-8 bytes (bcrypt limit; longer passwords are rejected, never truncated).
- Passwords are hashed with bcrypt at cost 12. Client-supplied `role` is ignored; the default role is `CUSTOMER`.
- Registration and login are rate limited (default 10 requests / 15 min / IP; override with `AUTH_RATE_LIMIT`).
- `POST /auth/refresh` is rate limited separately (default 30 requests / 15 min / IP; override with `AUTH_REFRESH_RATE_LIMIT`).

## Login

Unknown email and wrong password produce the same generic `401 INVALID_CREDENTIALS` to avoid user enumeration.

## Refresh token lifecycle

- Each login creates one `familyId`; refresh tokens are opaque 32-byte values.
- Only the SHA-256 hash is stored (`RefreshToken.tokenHash`).
- Successful refresh atomically claims the presented token (conditional `UPDATE ... WHERE revokedAt IS NULL AND expiresAt > now`), revokes it, and creates a successor token in the same family.
- Expired tokens are rejected with `401 REFRESH_TOKEN_EXPIRED` and do NOT revoke the family.
- Reuse of a revoked token is detected and the entire family is revoked (all tokens of the family get `revokedAt` set).
- Multi-tab limitation: two tabs refreshing at the same time with the same refresh token — the first rotation wins; the other request observes the token as revoked and triggers family-wide revocation, killing the rotated successor too. The frontend must use a single-flight refresh mechanism (one in-flight refresh request; concurrent callers await the same promise).

## Logout semantics

- `POST /auth/logout` requires an access token (Bearer) and the refresh token cookie.
- It revokes the family of the presented refresh token only; other devices/families remain valid.
- `POST /auth/logout-all` revokes every active refresh token of the authenticated user.

## Cookies

Refresh tokens are delivered only through the `rey_fashion_refresh_token` cookie:

- `HttpOnly`, `SameSite=Strict`, `Path=/api/v1/auth`.
- `Secure` is enabled automatically in production and can be forced with `COOKIE_SECURE=true` in other environments.
- Refresh tokens are never returned in JSON responses; access tokens are returned in JSON and held in memory by the client.

## CORS and CSRF

- CORS uses exact origins from `CORS_ORIGINS` (from `CORS_ORIGIN`). Credentialed CORS is not enabled.
- Cookie endpoints (`/auth/refresh`, `/auth/logout`, `/auth/logout-all`) reject requests whose `Origin` is not in the allowlist.
- Requests without an `Origin` header are currently allowed (same-origin/non-browser compatibility).
- Browser cross-origin cookie requests require an explicit CORS/credentials configuration; none is enabled in this stage.
- Recommended production architecture: same-origin reverse proxy (frontend and API under one origin) with `SameSite=Strict` cookies.

## JWT

- Access token signing secret: `JWT_ACCESS_SECRET` (minimum 32 bytes of entropy; mandatory in production).
- Refresh tokens are opaque (never JWTs); no refresh signing secret exists.
- HS256 only; verification pins `algorithms: ["HS256"]`.
- Minimal claims: `sub`, `jti`, `iat`, `exp`. Access tokens are valid for 15 minutes.
- `JWT_ISSUER` and `JWT_AUDIENCE` are mandatory in production and validated on every verification.
- The current user (including role) is loaded from the database on each authenticated request, so role changes take effect immediately.
