# Day 7 engineering and G1 review

December 7, 2026 · Clean starting HEAD `4605c40` · Local implementation verified · G1 submitted for maintainer acceptance

The private demo now has reusable server-side access control, bounded login and registration, and logout that survives application restart. The existing 101 tests and 22 added cases passed. On Atlas a separate process revoked a session and exited. A subsequent protected read rejected that token and accepted the same user's other session. The required development indexes were installed and verified. All fixture collections were removed.

## Security audit and decision

| Day 6 finding | Day 7 disposition |
|---|---|
| Removing browser storage left a copied token usable. Two logins with identical claims in one second could share a token. The 26-operation API, five models and JWT had no session-specific revocation facility. | Maintainer approved REST v0.3.0, one logout operation, a random UUIDv4 jti and one TTL-backed collection. Legacy sessions must sign in again. |
| /auth/me already verified HS256, two-hour expiry, issuer, audience and subject, then loaded the account. | The shared boundary adds strict session IDs, duplicate header rejection, revocation lookup and an expiry check after the DB round trips. Missing/inactive accounts receive 401. Current database role governs permission. |
| The brief used RESOURCE_NOT_FOUND. Day 2 approved NOT_FOUND for missing and foreign orders. | Kept 404 NOT_FOUND for both. Only the per-request UUID varies. Wrong general role receives 403. |
| Day 2 requires 10 auth attempts per 15 minutes per IP and normalized account. | Login and registration share both budgets, including successes. The optional five-failure and five-registration defaults in the brief were superseded by the approved limit. |
| Day 2 limits former partners to their own past association and requires immediate application-controlled socket invalidation, with a 15-second out-of-band fallback. | The history projection binds both partner profile ID and closed epoch. The logout service awaits a post-write callback. Socket connections, expiry timers, passive rechecks and transaction-time authorization have their own future tests. |

## REST request and session behavior

1. The app generates a request ID, installs the completion logger and Helmet, sets no-store on auth paths, applies exact-origin CORS and then the global 120/minute guard. Successful preflights finish in CORS.
2. POST login/register charge the socket peer before media checks or the 20 KiB JSON parser. The handler charges a syntactically valid normalized email, reserves a concurrency slot and calls the existing service. A failed parser still spends peer budget.
3. Protected requests strictly verify the bearer and resolve active identity, current database role and any required partner profile. A revoked jti returns 401. A clean lookup requires the revocation namespace and expected TTL index. Outages fail closed. The middleware attaches only userId, role and nullable partnerId. /auth/me returns the existing allowlisted DTO.
4. Role middleware accepts explicit allowlists. Scoped services then check the loaded object. Strict Zod schemas place parsed body, query and params in res.locals.input. Pagination defaults to page 1, limit 20, maximum 100. The history schema can use default 100, maximum 500. Future persistence code must explicitly select fields from this parsed input.
5. Logout validates the bearer and active user, performs a primary majority upsert keyed by jti, awaits the invalidation callback, and returns 200 with `{"ok":true,"data":{"revoked":true}}`. A retry for an active, unexpired session repeats the acknowledgement. Unavailable storage returns 503. A rejected token returns 401. A retry may repeat the callback, so a future subscriber must handle it idempotently.

The unique session key is the collection's string _id. The only other field is expiresAt. Its zero-second TTL index allows removal five minutes after JWT expiry. This grace accommodates small clock differences. JWT expiry is checked separately. DB and application clocks must stay synchronized. No raw bearer or account details are stored in revocation rows. The old application ignores this store, so invalidate outstanding tokens before any downgrade. Application-level revocation affects subsequent checks. A future queued job or transaction must check again when it starts.

## Role and resource matrix

| Operation or policy | Customer | Partner | Admin |
|---|---|---|---|
| Identity and logout | Own session | Own session | Own session |
| Order detail | Own order | Current profile on reserved active assignment | Operational order |
| Historical order trail | Own order | Denied | Operational order |
| Cancel eligibility | Own PENDING or ASSIGNED | Denied | PENDING, ASSIGNED, ACCEPTED. The future mutation must require a reason at ACCEPTED. |
| Operational order policy | Denied | Denied | Allowed |
| Live read | Own active order | Denied | Selected active order |
| Live write | Denied | Current active assignment and matching epoch | Denied |
| Own partner profile and former-job projection | Denied | Own profile, paired assignment/release only | Denied |
| Notification | Own recipient | Own recipient | Own recipient |

Live means ACCEPTED, PICKED_UP, IN_TRANSIT or ARRIVING. Both live policies require an active assignment and matching epoch. Terminal orders yield no live access. Former-partner rows contain only orderId, assignmentEpoch, assignedAt, endedAt and outcome. A new assignment cannot close a previous partner's incomplete segment. Policy functions return permission, a safe projection or a sanitized error. Order CRUD, selected-order socket subscriptions and GPS ingestion remain future work. Their handlers will need explicit DTOs, state/version predicates, history-age filtering and repeat checks inside transactions.

## Credential admission and operational risk

The peer key uses the trusted socket under trust-proxy false, including IPv6 /56 normalization. The account key uses the same trimmed lowercase email as login. Both keys are HMACs under a random per-process key. Each fixed window begins at first use. Admission increments synchronously before awaiting any work. Each map holds up to 4,096 keys by default and prunes expired windows both on use and on an idle timer. A full map retains existing counters and rejects a new key until the earliest expiry. 429 responses carry RATE_LIMITED and Retry-After. Two concurrent credential operations are allowed by default. There is no waiting queue. A busy slot returns a one-second retry.

These are private-demo operating limits. An attacker can temporarily spend another account's budget, and legitimate users behind a shared NAT can share a peer budget. Success does not clear the window. Restart resets the counters and HMAC key. Multiple serving processes would have independent budgets. Network timing equivalence, throughput and production lockout resistance were not measured. Logs record a request ID and fixed categories for credential failure, invalid token, inactive account, denied role/resource, throttling and successful revocation. The route template and fixed public error catalog keep private values out of responses and logs.

## Commands and actual results

All commands below ran from the repository root in PowerShell. The runtime selection used `$env:Path=(Split-Path (fnm exec --using 22.23.5 node -p "process.execPath"))+';'+$env:Path`. The development environment files remained local.

| Exact command | Exit | Observation |
|---|---:|---|
| `node --version` | 0 | v22.23.5 |
| `npm.cmd --version` | 0 | 11.4.1 |
| `npm.cmd ci` | 0 | 395 packages installed, 404 audited |
| `npm.cmd run contracts:check` | 0 | OpenAPI lint, 15/15 examples, internal refs and inventory passed. 27 REST operations, 7 socket events, 9 states, 17 transition rules. |
| `npm.cmd run format` | 0 | Formatted implementation and tests |
| `npm.cmd run lint` | 0 | Both workspaces passed with zero warnings |
| `npm.cmd run format:check` | 0 | All configured files passed |
| `npm.cmd test -w server -- tests/security.test.js` | 0 | 20/20 Day 7 security tests |
| `npm.cmd test` | 0 | Client 1/1, server 122/122. Includes the original 101, 20 new security cases and 2 new config cases. |
| `npm.cmd run build` | 0 | Vite built 14 modules and server entry syntax checks passed |
| `npm.cmd audit` | 0 | Zero reported vulnerabilities |
| `npm.cmd ls --all` | 0 | Resolved workspace dependency tree |
| `npm.cmd run db:indexes` | 0 | Applied the approved additive development migration |
| `npm.cmd run db:verify` | 0 | 24 indexes on 6 collections, MongoDB 8.0.40-patch-1d3ae863dea, replica set |
| `npm.cmd run test:db` | 0 | Commit, abort, constraint rollback, model/index cases and cleanup of 6 owned collections passed |
| `npm.cmd run test:auth:db` | 0 | All 6 auth groups plus cleanup of 3 owned collections passed |
| `npm.cmd run test:security:db` | 0 | All 6 security groups plus cleanup of 4 owned collections passed |
| `npm.cmd run test:db:ttl` | 0 | Atlas removed the eight-day-old location fixture, retained the fresh control, and cleanup passed |
| `node --env-file=server/.env server/scripts/http-smoke.js` | 0 | Loopback health 200, ready 200, unmapped 404. After controlled disconnect, ready 503 and health 200. Shutdown passed. |
| `git diff --check`, `git diff --cached --check` | 0 each | Working-tree and index whitespace checks passed |
| `git diff --exit-code HEAD -- package-lock.json docs/contracts/socket-events.json docs/contracts/state-machine.json docs/contracts/gps-policy.json` | 0 | Single root lock and the three v0.2.0 catalogs match HEAD |
| `git check-ignore -- client/.env server/.env`, `git ls-files -- client/.env server/.env` | 0 each | Both real env files ignored. Neither tracked. |
| `git status --short --untracked-files=all`, `git diff --cached --name-status`, `git ls-files --others --exclude-standard` | 0 each | New files reviewed separately. Index empty. |

A structural comparison against Git HEAD verified equality of every original REST operation definition. Only the approved REST amendment and checker inventory/examples changed. Hosted CI, Docker, client E2E, socket behavior and production load were unrun. Both actual Atlas TTL checks ran. There was no deployment, commit or push.

## Atlas evidence

The dedicated suite provisions customer, partner and admin identities in temporary collections, authenticates each and reads /auth/me. An owner reads a persisted notification fixture. An unrelated admin and a missing ID return the same 404 code. A partner gets 403 at the general role gate. A customer with an admin header gets 403 at a test-only admin route, then the same bearer succeeds after a DB role change. Disabling a fixture partner immediately denies /auth/me.

A child Node process opens its own DB connection, revokes the admin session through HTTP, closes the connection and exits. The independent reader rejects replay, accepts a second admin session and verifies a repeated logout leaves one row. It observes TTL deletion of a deliberately expired revocation row while the current row remains. Removing the TTL index on the run-owned fixture makes protected reads and logout return 503. The suite checks logs for fixture credentials, tokens, identifiers and connection secrets. Existing accounts and their roles and passwords were untouched.

## Backend structure and changed files

| Location | Files |
|---|---|
| Root | README.md, CHANGELOG.md, package.json |
| server | package.json, .env.example |
| server/src | app.js, server.js |
| server/src/auth | accounts.js, routes.js, service.js, token.js, validation.js. New authorization.js, limits.js, resources.js. Existing password.js supplies bcrypt cost 12. |
| server/src/config | env.js, indexes.js |
| server/src/middleware | errors.js, logging.js. New validation.js. |
| server/src/models | index.js and new RevokedSession.js |
| server/tests | auth.test.js, auth.integration.js, config.test.js, database.integration.js. New security.test.js and security.integration.js. |
| docs/contracts | openapi.json, check-day2.ps1 |
| docs/templates | server.env.example |
| docs | API.md, ARCHITECTURE.md, DATABASE.md, DEBUGGING.md, DECISIONS.md, DEPENDENCIES.md, DEPLOYMENT.md, IMPLEMENTATION.md, OPERATIONS.md, PRD.md, PROGRESS.md, REALTIME.md, SECURITY.md, SETUP.md, TESTING.md, TRACEABILITY.md and this DAY_07_REVIEW.md |

## Learning guide

| Concept | Tracker example and risk | Verification |
|---|---|---|
| Authentication and authorization | A bearer establishes which account is calling. A separate check decides whether that account may read a notification. A valid login alone grants no access to another recipient. | Atlas authenticated all roles, then rejected a foreign reader. |
| RBAC | An explicitly permitted role can enter an operational handler. A partner cannot acquire admin access by submitting a role header. | All three roles were tested against each allowlist, including multi-role lists. |
| Resource ownership and IDOR | Changing the order ID in a URL must never expose another customer's address. | Test HTTP routes returned identical public 404 errors for missing and foreign objects apart from the request ID. |
| Least privilege | A former partner needs proof of their own assignment outcome. Returning the current order could disclose a successor or later events. | The projection test checked the exact five keys, matching profile and closed epoch. |
| Default deny | An empty allowlist, unknown role or missing identity cannot authorize a handler. | Each condition has a focused negative test. |
| HTTP 401, 403, 404 | Missing credentials require login (401). A signed-in partner at an admin route lacks permission (403). A customer requesting another owner's object gets 404 to avoid disclosing that it exists. | HTTP and Atlas fixtures exercised all three responses. |
| JWT expiry and revocation | Expiration ends a token after two hours. Logout must also stop a copied token during those two hours. | Expired tokens failed offline. Cross-process Atlas replay failed after logout. |
| Current DB role and token role | A signed role claim records the role at issue time. Using it forever could retain removed privileges. | Day 6 tests reloaded a customer despite the stale claim. The Atlas fixture changed a role and exercised a protected admin route. |
| Brute force | Repeated guesses for one demo password consume account and peer budgets. Cost-12 comparisons also occupy finite worker capacity. | Synthetic boundary and concurrency cases verify rejection before additional credential work. |
| Credential stuffing | Attempts using credentials from other services can move across accounts or peers. Protecting only one dimension leaves a gap. | Separate tests rotate identities on one peer and peers for one normalized identity. |
| Rate limiting | A window caps how often a caller can attempt credentials. A successful login does not replenish it. | A controlled clock admitted attempts 1–10, rejected 11 and admitted again after expiry. |
| IP and account throttling | A shared peer budget protects work across many account names. An account budget follows the same normalized address across peers. | Tests covered case variations, spoofed forwarding headers and malformed traffic. |
| Lockout denial of service | Someone can spend another user's temporary budget. Expiry allows recovery without permanently disabling the account. | Controlled-clock recovery was observed. Real-world abuse frequency is unmeasured. |
| Counter races | Two attempts checking capacity before either increments could both enter. Admission increments before the first await. | Concurrent promises exhausted the account budget and the independent work limit without over-admission. |
| Mass assignment | Directly passing user input into a DB update could change role or ownership. Strict schemas reject extra fields and services explicitly select persisted fields. | Invalid roles, extra fields, invalid ObjectIds, unrecognized query operators and pagination bounds were rejected. |
| Fail closed | If the revocation store is unreadable, a previously revoked bearer must never be assumed valid. | Mock outages and a missing real fixture index yielded 503. Failed logout writes did not notify listeners. |
| Frontend-only authorization | Hiding an admin button cannot restrict a direct HTTP request. Only server-side identity and role checks can do that. | The Atlas test sent an admin header directly and received 403 until the actual database role changed. |
| Socket.IO authorization | A passive connection can outlive a JWT or a role change. It must disconnect on application invalidation, expire on time, and recheck out-of-band changes within 15 seconds. | The REST callback order is covered. Connection, room isolation and passive receipt remain Day 15 acceptance tests. |

## G1 acceptance checklist

| Foundation criterion | Local evidence |
|---|---|
| Reproducible installation, pinned runtime, approved contracts | Clean npm ci, 15 examples, unchanged dependency lock and original operation definitions |
| Model/index integrity and replica-set atomicity | 24 verified indexes, real commit/abort/constraint failure, observed TTL behavior |
| Secure startup, shutdown, liveness, readiness and error handling | Offline lifecycle suite and live loopback smoke including controlled outage |
| Passwords, controlled provisioning and active identity | Cost-12 bcrypt, private registration, real three-role login and inactive/deleted denials |
| JWT session security | HS256, strict claims, expiration, durable logout, replay rejection, session isolation, TTL and fail-closed access |
| RBAC, ownership and validation | Role matrix, same foreign/missing errors, safe historical projection, notification privacy, query/body validation |
| Auth admission and safe logs | Peer/account limits, concurrency and capacity tests, controlled recovery, sanitized events |
| Required decisions and evidence | Session amendment approved and implemented. Local regression gates passed. FR-02 and T04/T05/T20 retain their future feature cases. |

**Gate disposition.** No known local Day 7 implementation blocker. G1 closure awaits the maintainer's review. Hosted CI and future feature-specific tests remain outstanding at their own milestones. The next separately authorized task is Day 8 customer order creation with idempotency, own list/detail, and PENDING cancellation.

Suggested commit: `feat(security): enforce RBAC ownership policies and authentication throttling`.
