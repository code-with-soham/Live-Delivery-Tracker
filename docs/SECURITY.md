# Authentication, authorization and location privacy

**Baseline:** 0.2.0 | Approved specification | Application implementation pending


## Threat model
Actors: anonymous attacker, malicious customer, malicious partner, compromised token, overly broad admin, accidental data exposure. Assets: addresses, live GPS, historical trail, credentials, assignment state. Boundaries: browser untrusted, REST/socket entrypoints, DB, external tile provider, AI tools. Treat role in token as hint, reload active user and role from DB; partner ownership via profile userId, not confusing user ID with partner ID.

| Risk | Required controls / verification |
|---|---|
| Account takeover | bcrypt cost 12 (benchmark), 8–72 UTF-8 bytes password, normalized email, 10 auth attempts/15min per IP + normalized account; generic invalid login; JWT HS256 only, issuer/audience/sub/exp, >=32 random byte secret |
| Privilege escalation | registration role allowlist customer/partner; admin seed CLI only; strict Zod rejects unknown fields; never serialize hash or trust client roles |
| IDOR | ownership on all order/partner/notification reads and actions, joins, GPS and history; 404 NOT_FOUND for missing or foreign order detail/history and owner-scoped cancel after role checks; matching NOT_FOUND join ack; 403 for disallowed endpoint role |
| Token theft | sessionStorage baseline (XSS risk), no localStorage, no token URL/log; clear on logout/expiry, disconnect socket and clear app state; no refresh token; server token remains valid until expiry (document limitation) |
| Socket bypass | handshake verifies JWT/current user; Origin allowlist including WebSocket upgrade, per-event auth, expiry disconnect, periodic active check, bounded rooms/payload/rate; no token in query |
| Race / forged GPS | transactions, version and epoch CAS, persisted shared rate floor, timestamp and accuracy checks; GPS spoofing not fully preventable |
| Injection / DoS | strict schema no raw Mongo operators, bound ObjectIds, 20KB HTTP JSON, 4KB socket event limit, general 120 req/min per IP and GPS-specific limiter, pagination, Helmet and CSP, no dangerous HTML |
| Data leakage | role-specific DTOs; no raw GPS/email/token in logs; avoid third-party analytics; map tiles reveal approximate viewport/IP to provider; visible attribution and privacy disclosure |

## Access matrix
Customer own order details and order-specific historical samples; live only ACCEPTED through ARRIVING. Partner own profile + currently assigned active order; prior job summary via status history, no history trail API by default. Admin operational order details, eligible idle partner location via nearby search, active tracking for selected orders; no live idle map for customers, no GPS write as admin. Notifications own recipient only. Users list admin only, safe ID/name/role/activity; no passwordHash, no contact export. Deactivated user denied; no admin deactivation UI in MVP. Production would need revocable sessions, MFA, refresh rotation, audit and data erasure process; not claimed.

Private demo registration is closed by the server before account lookup. Only seeded synthetic accounts can log in. Isolated dev/test may exercise registration. Passive subscribers disabled out of band are disconnected within 15 seconds; fail closed on validity-check failure. Explicit revocation disconnects immediately.

Consent: before online state show what is collected, why, who can see it, 7-day historical retention and how to go offline. Idle fix used only for dispatch, never in order trail. Active location visible only to assigned order owner/admin, explicit indicator; offline clears current position, terminal/reject clears active snapshot. Customer can see only historical samples collected during their own delivery for <=7 days; no future tracking; trail cutoff checked at query, TTL asynchronous. Use synthetic/demo addresses in public deployment; do not publish real home coordinates. Logging redaction incl request bodies, auth headers, socket payloads; request ID/status/latency/rejection codes only. Config secrets in server env, .env ignored. Use TLS HTTPS/WSS; local localhost exception. No legal compliance certification.

Day 5 uses Helmet defaults, disables X-Powered-By, and accepts exactly CLIENT_ORIGIN for browser CORS with bearer and idempotency headers. Foreign origins receive 403 FORBIDDEN. Originless clients can reach public routes. Browser CORS cannot establish identity. Proxy trust defaults to false. A process-local IP limiter enforces 120 requests/minute on requests continuing past CORS. Valid preflights finish in CORS. Identity-specific limits belong to Day 7.

The process generates each UUID request ID, ignoring incoming IDs. One completion or abort record contains the registered route template or unmatched, method, status, duration, outcome, request ID and an allowlisted error code when applicable. Logged values exclude request input, bodies, query strings, headers, DB errors and credentials. Response text comes from a fixed catalog.

## Implemented Day 6 identity boundary

Private and production registration is closed. Explicit open registration is limited to development/test on an approved development database. The accepted public roles are customer and partner. Passwords retain all whitespace, satisfy the OpenAPI eight-character minimum and fit bcrypt's 72-byte UTF-8 limit. bcrypt uses a fresh salt at cost 12. Login compares against a cost-12 dummy checksum for missing users and returns one generic failure for missing, incorrect and inactive credentials. Network timing equivalence is unverified.

HS256 tokens contain sub, role, iss, aud, iat and exp with a 7200-second lifetime. Verification requires the configured issuer and single audience, a valid signature and subject, a known role, a nonfuture issued time and correct expiry. /auth/me resolves current role and activation from MongoDB. A copied token remains usable after browser logout until expiry or account deactivation. The only admission guard in this slice is the Day 5 120/minute per-IP guard. Keep the backend loopback-only pending the Day 7 auth-specific limits and authorization work.
