# Test strategy, edge-case matrix and acceptance evidence

**Contract versions** · REST v0.3.0 · State, GPS and socket catalogs v0.2.0


Vitest for pure units and integration; Supertest with real replica-set test DB; socket.io-client with actual server; Playwright three isolated browser contexts; synthetic GPS simulator. Never use production DB or live personal data. Test transaction abort, indexes and concurrent writes against real Mongo replica set, not mocks. Unit fake clock for deterministic thresholds. Test contract response validation with OpenAPI-compatible validator and per-event JSON Schema; verify runtime Zod matches contracts. Target 80% domain-service line coverage; critical cases required regardless of coverage.

| ID | Level | Scenario | Expected result |
|---|---|---|---|
| T01 | API | Public admin role, extra role/status fields, invalid email/password | 400, no insert, hash absent |
| T02 | API/DB | Duplicate normalized email, partner profile failure | 409; transaction no partial user |
| T03 | API | Valid login, wrong password, inactive user, malformed token | correct identity or 401; generic credentials error |
| T04 | API | Customer B tries A detail/cancel/history; partner B tries A | 404 identical to missing for owner-scoped detail/cancel/history; no data/mutation |
| T05 | API | Auth brute force, invalid ObjectId, Mongo operator injection, large body | 429/400/413; no query injection |
| T06 | API | Create valid order, duplicate key same/different payload | PENDING with version0; same order / 409 |
| T07 | API | Pagination, status filter, empty list, role projection | safe bounded deterministic DTO |
| T08 | API | Online without consent/fix, offline reserved | 400/409; no eligibility change |
| T09 | API | Idle fix valid/poor/stale, offline clears | valid eligible, no trail/room broadcast; offline null |
| T10 | DB | Known points at 0.5/2/8km, busy/stale/offline, missing index | sorted 0.5/2 within 5km; 503 readiness missing index |
| T11 | unit/API | Every state pair × actor incl terminal; stale version | allowed exact table only, 409 or 403; no side effects |
| T12 | DB race | Two orders compete for one partner, 100 repeated runs | max one win; linked docs consistent |
| T13 | DB race | Two partners compete for one order, cancel vs assign | max one reservation or clean cancel; no orphan |
| T14 | DB fault | Inject failure after partner claim before order/notification | all writes rollback; no event |
| T15 | API/job | Reject, expired offer accept vs sweep, unassign after pickup | release atomically; 409 for expired/post-pickup |
| T16 | DB | Delivered/cancelled/failed release | clear active snapshot and partner location; no new reservation until fresh idle fix |
| T17 | socket | Missing/expired token, invalid Origin, inactive user | handshake refused; expiry disconnect |
| T18 | socket | Customer B joins A, guessed room, ASSIGNED join | foreign/missing NOT_FOUND; entitled ASSIGNED null location; PENDING/terminal INACTIVE_TRACKING and no membership |
| T19 | socket/API | Valid active GPS; idle vs active route misuse | accepted persisted then room emit; misuse 409/403 |
| T20 | security | Deactivated account, token expiry on established socket, session reset | no new authorized actions; expiry disconnect; periodic revocation bound |
| T21 | unit/integration | bad coords, NaN, accuracy>250, sample old/future/duplicate, impossible speed | reject; no state/emit; named coords conversion test |
| T22 | socket race | Two tabs + REST spam same partner within 2.5s; flood attempts | one accepted per floor; 429 others; no bypass |
| T23 | socket/E2E | Network drop, restart, refresh, missed GPS and status | DB snapshot; no rollback in UI version/seq |
| T24 | DB/API | Notifications transaction, duplicate version, unread and mark own | persisted once; no other recipient access |
| T25 | socket race | Terminal/reject vs GPS and join, old assignment epoch | no live emit after committed terminal/unassign; no stale join/old writer |
| T26 | simulator | 3s route interpolation, fault modes, restart | normal speed <=55m/s; invalid modes rejected |
| T27 | E2E | Permission denied/unavailable/timeout, background suspend, logout | clear watcher, stale, recover permission; no silent tracking |
| T28 | E2E | Map updates 50 times, user pan/follow, tile failure | same map instance; text alternative; attribution |
| T29 | E2E | No new sample >30s, disconnected, slow server | stale within 1s target, distinct connection badge, no fake live |
| T30 | E2E | Three roles create -> assign -> accept -> move -> deliver | correct state, notifications, tracking and cleanup |
| T31 | DB/API | Trail sampling and >7-day cutoff, terminal history | first + threshold samples; TTL index; no expired/idle/future data |
| T32 | manual/E2E | 360px/1280px, keyboard, contrast, reduced motion | all core actions usable, readable, no color-only info |
| T33 | load | 20 partners × 40 viewers, 10min, 3s updates | measure p95 target, errors, memory, storage; report actual |
| T34 | fault | DB unavailable, process restart, malformed events | 503/ack, no unpersisted event, recovery |
| T35 | deployment | Fresh clone local replica-set demo | verified reproducible scripts, seed and simulator |
| T36 | deployment | Optional cloud HTTPS/WSS/cold start | browser GPS, WSS upgrade, CORS, readiness, rollback; skip with reason if unavailable |

## Simulator specification
Use Kolkata synthetic route waypoints (not user GPS). Interpolate between waypoints at target 8m/s (24m per 3s); last segment shortened if needed. Token and order from env, current epoch via authorized active API. Fresh timestamps at each send, normal validation path, no bypass. Fault modes: bad accuracy, 95 latitude, teleport, old/future time, duplicate, rate spam, disconnect/reconnect; each expected rejection asserted. Stop timer on disconnect, resume only after state sync, no duplicate intervals. Don't log raw coordinates or tokens. Test browser sensor emulation separately. No actual simulator code in baseline.

Day 2 regression cases (runtime execution pending): T01 checks closed registration before lookup and isolated dev/test signup. T07 checks that after A rejects and B accepts, A sees only their ended assignment and release ack. T12/T15 race the twentieth offer and ensure the cap permits cancellation. T20 checks queued token expiry and passive revocation within 15s. T22 alternates availability/idle/active REST/socket and malformed attempts across reconnects. T25 races expiry/GPS/join with full and timed-out queues; assert no write by expired waiters and no post-release emit.

Evidence: command, commit SHA, date, environment, pass/fail/skipped counts, logs redacted, benchmark dataset and p95; failure linked to task. Tests not run yet. P0 security/atomicity cannot be waived; optional cloud may be replaced by local verified demo. Release gate requires documented pass evidence and fresh clone.

## Day 3 foundation smoke tests

The client smoke renders the heading. The server smoke sends a request through Express and verifies the 404 response and absence of the framework header. Foundation CI installs the root lockfile, validates OpenAPI and the Day 2 fixtures, checks lint and formatting, executes both smoke tests and builds. See PROGRESS for actual local execution. T01–T36 remain feature-level work.

## Day 4 database evidence

`npm test` runs schema/configuration tests without credentials. `npm run test:db` requires a real replica set and reports failure when configuration, topology, indexes or assertions fail. The suite verifies native uniqueness, default password projection, geospatial filtering, partial reservations, deduplication and three two-collection transaction outcomes. It records ownership of random test collections and verifies their removal. `npm run test:db:ttl` independently checks expiration with an eight-day-old record and a fresh control, polling for up to 120 seconds. [Actual results](DAY_04_REVIEW.md)

## Day 5 HTTP tests

`npm test` runs credential-free configuration, middleware, error, readiness and lifecycle tests, including an occupied port, an unfinished request, a late ping and a client abort. The separate live HTTP smoke opens a loopback listener against the isolated database, checks both public probes and the unknown-route envelope, then closes only its own connection to verify the 503/200 split. [Commands and results](DAY_05_REVIEW.md)

Day 6 verified T01–T03 at the HTTP and database boundaries. `npm test` runs 35 new synthetic auth cases in addition to the previous 66. `npm run test:auth:db` uses randomly scoped collections to exercise concurrent signup, private provisioning and all-role login, current identity, stored bcrypt hashes, forced profile rollback and cleanup. Secrets stay in memory. [Exact commands and outcomes](DAY_06_REVIEW.md)

## Day 7 security evidence

Run `npm.cmd test -w server -- tests/security.test.js` for 20 focused cases. The full offline suite also retains the 101 existing tests and adds two configuration boundary cases, for 123 total. Run `npm.cmd run test:security:db` against an approved development replica set for real role changes, notification ownership, cross-process replay, TTL removal and fail-closed storage checks. It drops a TTL index only on its own temporary collection, then verifies cleanup.

T04 covers owner/foreign/missing objects and private former-partner projections in policy fixtures. T05 covers credential admission, strict input, ObjectIds, pagination and the existing body guard. T20 covers active account/role reload, token expiry and session revocation on REST. Production order endpoints, transactional rechecks and passive socket receipt have later acceptance cases. [Commands, results and limits](DAY_07_REVIEW.md)

## Day 8 order coverage

Run `npm.cmd test -w server -- tests/orders.test.js` for validation, auth, authorization, hashing, duplicate classification, pagination, safe DTOs and conditional writes. Run `npm.cmd run test:orders:db` for native unique-index races, independent customer keys, cancellation contention, intentional notification failure and five live success responses checked against OpenAPI. It starts the real server on loopback with prefixed models, then confirms collection removal. T06 is verified. T04 and T07 have order detail/list evidence. T11 covers only PENDING cancellation, including stale and terminal requests. [Commands and persisted outcomes](DAY_08_REVIEW.md)

## Day 9 verification

Run `npm.cmd test -w server -- tests/partners.test.js` for 43 deterministic offline tests. These cover profile disclosure, role and session checks, strict input, withdrawal, reserved state, guarded write misses, clock and speed edges, attempt expiry and capacity, and freshness recovery. The default offline suite requires no Atlas access.

Run `npm.cmd run test:partners:db` separately. It uses real loopback HTTP, isolated Atlas collections, a controlled GPS clock and live OpenAPI validation. Two submissions must produce one committed sample. Offline must clear the latest fix whether the concurrent idle write committed first or was denied. Check the retained server floor, subsequent denial, unchanged control order, empty trail and notification collections, and independent cleanup. [T08 and T09 results](DAY_09_REVIEW.md#live-evidence) cover REST. T27 remains a browser test.

## Day 10 T04, T07 and T11

Run `npm.cmd test -w server -- tests/transitions.test.js tests/admin.test.js tests/orders.test.js` without Atlas. T11 covers each rule, four actor categories, all state pairs and operations, invalid counters, custody, expiry, count limits and epoch mismatches. The cancellation retry and rollback doubles check service behavior. [Rule-level coverage](DAY_10_REVIEW.md#transition-matrix) separates policy from persistence.

Run `npm.cmd run test:lifecycle:db` for the extended order suite. It repeats Day 8 cancellation contention, rollback and owner disclosure checks and adds admin enumeration, filters, global counts, query plans, revocation and response validation on isolated Atlas. T04/T07 still need partner active/history and trail checks as applicable. T11 still needs deferred production writers.
