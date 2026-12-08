# Authentication, authorization and location privacy

**Contract versions** · REST v0.3.0 · State, GPS and socket catalogs v0.2.0


## Threat model
Actors: anonymous attacker, malicious customer, malicious partner, compromised token, overly broad admin, accidental data exposure. Assets: addresses, live GPS, historical trail, credentials, assignment state. Boundaries: browser untrusted, REST/socket entrypoints, DB, external tile provider, AI tools. Treat role in token as hint, reload active user and role from DB; partner ownership via profile userId, not confusing user ID with partner ID.

| Risk | Required controls / verification |
|---|---|
| Account takeover | bcrypt cost 12 (benchmark), 8–72 UTF-8 bytes password, normalized email, 10 auth attempts/15min per IP + normalized account; generic invalid login; JWT HS256 only, issuer/audience/sub/exp, >=32 random byte secret |
| Privilege escalation | registration role allowlist customer/partner; admin seed CLI only; strict Zod rejects unknown fields; never serialize hash or trust client roles |
| IDOR | ownership on all order/partner/notification reads and actions, joins, GPS and history; 404 NOT_FOUND for missing or foreign order detail/history and owner-scoped cancel after role checks; matching NOT_FOUND join ack; 403 for disallowed endpoint role |
| Token theft | sessionStorage baseline (XSS risk), no localStorage, no token URL/log; clear on logout/expiry, disconnect socket and clear app state; no refresh token; v0.3.0 server logout revokes the presented session until its token expires |
| Socket bypass | handshake verifies JWT/current user; Origin allowlist including WebSocket upgrade, per-event auth, expiry disconnect, periodic active check, bounded rooms/payload/rate; no token in query |
| Race / forged GPS | transactions, version and epoch CAS, persisted shared rate floor, timestamp and accuracy checks; GPS spoofing not fully preventable |
| Injection / DoS | strict schema no raw Mongo operators, bound ObjectIds, 20KB HTTP JSON, 4KB socket event limit, general 120 req/min per IP and GPS-specific limiter, pagination, Helmet and CSP, no dangerous HTML |
| Data leakage | role-specific DTOs; no raw GPS/email/token in logs; avoid third-party analytics; map tiles reveal approximate viewport/IP to provider; visible attribution and privacy disclosure |

## Access matrix
Customer own order details and order-specific historical samples; live only ACCEPTED through ARRIVING. Partner own profile + currently assigned active order; prior job summary via status history, no history trail API by default. Admin operational order details, eligible idle partner location via nearby search, active tracking for selected orders; no live idle map for customers, no GPS write as admin. Notifications own recipient only. Users list admin only, safe ID/name/role/activity; no passwordHash, no contact export. Deactivated user denied; no admin deactivation UI in MVP. Production would need additional controls including MFA, refresh rotation, audit and data erasure process; not claimed.

Private demo registration is closed by the server before account lookup. Only seeded synthetic accounts can log in. Isolated dev/test may exercise registration. Passive subscribers disabled out of band are disconnected within 15 seconds; fail closed on validity-check failure. Explicit revocation disconnects immediately.

Consent: before online state show what is collected, why, who can see it, 7-day historical retention and how to go offline. Idle fix used only for dispatch, never in order trail. Active location visible only to assigned order owner/admin, explicit indicator; offline clears current position, terminal/reject clears active snapshot. Customer can see only historical samples collected during their own delivery for <=7 days; no future tracking; trail cutoff checked at query, TTL asynchronous. Use synthetic/demo addresses in public deployment; do not publish real home coordinates. Logging redaction incl request bodies, auth headers, socket payloads; request ID/status/latency/rejection codes only. Config secrets in server env, .env ignored. Use TLS HTTPS/WSS; local localhost exception. No legal compliance certification.

Day 5 uses Helmet defaults, disables X-Powered-By, and accepts exactly CLIENT_ORIGIN for browser CORS with bearer and idempotency headers. Foreign origins receive 403 FORBIDDEN. Originless clients can reach public routes. Browser CORS cannot establish identity. Proxy trust defaults to false. A process-local IP limiter enforces 120 requests/minute on requests continuing past CORS. Valid preflights finish in CORS. Day 7 adds a separate credential budget.

The process generates each UUID request ID, ignoring incoming IDs. One completion or abort record contains the registered route template or unmatched, method, status, duration, outcome, request ID and an allowlisted error code when applicable. Logged values exclude request input, bodies, query strings, headers, DB errors and credentials. Response text comes from a fixed catalog.

## Historical Day 6 identity boundary (v0.2.0)

Private and production registration is closed. Explicit open registration is limited to development/test on an approved development database. The accepted public roles are customer and partner. Passwords retain all whitespace, satisfy the OpenAPI eight-character minimum and fit bcrypt's 72-byte UTF-8 limit. bcrypt uses a fresh salt at cost 12. Login compares against a cost-12 dummy checksum for missing users and returns one generic failure for missing, incorrect and inactive credentials. Network timing equivalence is unverified.

HS256 tokens contain sub, role, iss, aud, iat and exp with a 7200-second lifetime. Verification requires the configured issuer and single audience, a valid signature and subject, a known role, a nonfuture issued time and correct expiry. /auth/me resolves current role and activation from MongoDB. A copied token remains usable after browser logout until expiry or account deactivation. The only admission guard in this slice is the Day 5 120/minute per-IP guard. Keep the backend loopback-only pending the Day 7 auth-specific limits and authorization work.

## Current REST controls · v0.3.0

Authentication requires a signed HS256 bearer with a random UUIDv4 jti, expected issuer and audience, ObjectId subject and exactly two hours between iat and exp. Each protected read loads the active account and current role from the primary, verifies revocation storage, and rechecks expiry after the reads. Deleting or disabling the account denies the next protected call. Re-enabling it permits unexpired, individually unrevoked sessions under this account-state policy. Role changes apply at the next check. Browser storage deletion alone leaves a copy usable. An acknowledged server logout invalidates all copies of that session.

A shared credential budget counts all login and registration attempts. The peer check precedes body parsing. The account check uses the same trimmed lower-case email normalization as login before database or bcrypt work. Malformed requests still spend peer budget. Each fixed window allows 10 attempts over 15 minutes per peer and per account. A successful login consumes one attempt. The server derives the peer from the socket, groups IPv6 by /56, and stores HMAC keys under an ephemeral random key. Each map holds at most 4,096 keys by default, sweeps expired entries on access and schedules cleanup while idle. A full map rejects new keys until an entry expires. Two concurrent credential operations and zero waiting slots bound expensive work. Restart clears budgets. Shared NAT, deliberate attempts against one address, and saturation can temporarily deny a legitimate login. A private single process remains the operating assumption.

General role denial yields 403. An authorized role reading a foreign or missing scoped object gets the same 404 NOT_FOUND envelope. The former-partner projection includes five fields from a matching closed assignment epoch. Admins can read operational orders and only their own notifications. Future writes must repeat authorization and state checks in the transaction. Security logs add a fixed event category to the existing HTTP completion record. [Matrix, failure modes and tests](DAY_07_REVIEW.md)

## Order resource checks

Owner-scoped order queries carry customerId into MongoDB. Active-partner detail requires the current profile ID, an active reserved order and the matching activeOrderId on that partner’s own profile. Former partners receive the generic 404, including after a successor accepts. Current-partner detail excludes live GPS and filters status history to that profile and assignment epoch. Owner/admin live snapshots require an active state, matching epoch and matching tracking sequence. PENDING hides partner identity and live GPS. Only name and vehicle type are loaded for the partner display. Order responses use explicit fields and no-store. Revocation checks run at admission and again at the protected write boundary. A logout racing an already-admitted database write cannot recall that write. [Day 8 disclosure tests](DAY_08_REVIEW.md)

## Partner location privacy

Login and registration grant no consent. Online requires explicit consent and a valid fix. An unreserved partner can withdraw via offline even after exhausting GPS attempts, subject to general HTTP limits. A reservation blocks all three changes (online, offline and idle) with PARTNER_BUSY. No operation releases an assignment. Aging out excludes a point from dispatch. Withdrawal removes the latest idle point and consent immediately on commit.

Use only the verified account and its current profile. Both mutations recheck token, revocation, active account and role before writing. Logout prevents subsequent authenticated writes. It cannot retract a write already past its final identity check. Withdrawal changes the guarded document, so a delayed idle write cannot overwrite the cleared state. A new explicit online request can establish fresh consent.

Responses exclude coordinates, consent timestamps and rate metadata. Keep request bodies, precise positions, credentials, bearer values, connection strings and private identifiers out of logs. Use request IDs, fixed categories and status codes. Time and speed checks detect implausible samples but cannot establish device authenticity.

## Lifecycle and admin reads

Admin lists use the existing bearer, current database role, active account and persistent revocation checks before query validation. Project only OrderSummary, User and Partner fields. Admin order summaries include address labels. Never log those labels or unrestricted documents. Partner pages omit the precise point. User pages omit credentials and email.

Lifecycle callers cannot set actors, history, timestamps or counters. The policy checks owner or current association before disclosing conflicts to a partner or owner. Expiry requires an internal capability. Cancellation reauthorizes on every transaction attempt. The existing 404 response hides foreign and absent orders alike. [T04, T07 and T11 scope](DAY_10_REVIEW.md)
