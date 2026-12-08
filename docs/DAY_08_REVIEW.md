# Day 8 engineering review

December 8, 2026 · Starting HEAD `06754ad`, clean main · G1 accepted by the maintainer · G2 in progress

Customers can create an order, retry creation after a lost response, and list their own orders. Shared detail enforces the caller's role and relationship to the order. An owner or admin can cancel an unreserved PENDING order. The order, its cancellation history and the customer notification commit together. The private loopback API passed the Atlas smoke workflow and the concurrency checks below.

## Implemented wire contract

All paths below use `/api/v1`. Success uses `{ok:true,data}`. Failures use the existing error envelope with a server-generated request ID. Order responses carry Cache-Control no-store. Authentication, CORS, the global HTTP guard, JSON media and 20 KiB size checks and sanitized logging remain on the production path.

| Operation | Input and access | Response |
|---|---|---|
| POST /orders · post_orders | Customer bearer, one Idempotency-Key, pickupAddress, dropoffAddress, pickup, dropoff, optional packageNotes | 201 Order for first creation and equivalent replay. 409 IDEMPOTENCY_CONFLICT for changed content. |
| GET /orders/my · get_orders_my | Customer bearer. Optional page, limit and status | 200 with items of OrderSummary, page, limit and filtered total |
| GET /orders/{id} · get_orders_id | 24-hex order ID. Owner, operational admin or current reserved partner | 200 Order. Missing and foreign both yield 404 NOT_FOUND. |
| PATCH /orders/{id}/cancel · patch_orders_id_cancel | Owner or admin, 24-hex ID, nonnegative integer expectedVersion, optional reason of 1–300 characters | 200 Order after PENDING cancellation. Stale version gives 409 VERSION_CONFLICT. Illegal state gives 409 INVALID_TRANSITION. Eligible reserved cancellation is deferred and returns 503 SERVICE_UNAVAILABLE. |

OrderSummary contains id, customerId, nullable partnerId, addresses, status, version, assignmentEpoch and creation/update timestamps. Order additionally includes named pickup and dropoff points, nullable packageNotes, trackingSeq, nullable latestLocation, nullable partner display, nullable offerExpiresAt and statusHistory. Each history entry explicitly selects status, from, changedBy, partnerId, timestamp and note. Dates are UTC ISO strings. The private create key, fingerprint, raw model, credentials, profile GPS and rejected-partner list never enter those DTOs. The source of truth is the [approved OpenAPI contract](contracts/openapi.json).

## Creation and replay

Addresses accept 1–200 Unicode code points and must contain content after trimming. Interior whitespace and case are preserved. Each point is a strict object with finite numeric latitude in [-90, 90] and longitude in [-180, 180]. Optional notes accept a string up to 300 code points and preserve whitespace. A null notes field is invalid. Extra fields and operator-shaped inputs fail validation. The service explicitly constructs the database document and derives the customer from the verified account.

New orders start PENDING with version, assignmentEpoch and trackingSeq at zero, isActiveAssignment false and an empty rejectedPartnerIds array. No current partner, offer or latest snapshot is created. The single initial history entry records create, PENDING, epoch zero, the verified customer's ID and server time. The public entry has null from, partnerId and note. A single document insert atomically includes that history. Creation adds no notification. MongoDB stores each point as [longitude, latitude].

A single trimmed, case-sensitive Idempotency-Key must be 16–80 characters. Duplicate or missing headers fail. The SHA-256 input is UTF-8 JSON of an ordered array containing the two normalized addresses, pickup [longitude, latitude], dropoff [longitude, latitude], and the notes string only when present. This representation gives equivalent named-point property orders and numeric spellings the same fingerprint. An omitted note differs from an explicit empty string. The fingerprint contains no transport metadata. The unique index scopes the key by customer.

Creation attempts a majority-acknowledged insert. Only duplicate error 11000 with the exact customerId/createKey key pattern takes the replay path. It reads the winner by both fields on the primary with majority read concern. Matching content returns the current DTO at 201, even after cancellation. A verified differing fingerprint yields 409. Missing, unreadable or malformed winning metadata yields 503. A client with an uncertain write outcome can retry the same key and payload. Other unique constraints retain their own error handling.

## Listing, detail and cancellation

Both list queries include the current customer ID and the same optional status. Page defaults to 1 and limit to 20, with a maximum limit of 100. Numeric parameters and the calculated offset must be safe integers. A page beyond the count returns an empty list without performing the offset scan. Each query uses the existing customerId/createdAt index and has a five-second database deadline. An initial Atlas explain on the tiny fixture chose a different plan. The service now explicitly selects the approved customer/date index. The final explain confirmed that index plus a sort stage for descending createdAt and descending _id. Filtering by status and deep offsets can still cost work within one customer's data. Count and page are separate reads. Inserts or status changes can move items between requests or cause count/page drift.

Detail restricts MongoDB reads by role. A customer supplies only the order ID. The server adds customerId. A partner must match the order's profile, reserved state and active flag, and their own profile must point back to the order. Admin reads stay within the operational DTO. A former or unrelated partner gets the same public miss as a nonexistent ID. A current partner sees only history for their current profile and epoch. Partner display loads user name and vehicle type. PENDING returns null partner and location. Only an owner or admin may receive an accepted-through-arriving snapshot with matching sequence and epoch. Distance is straight-line from the stored order fix to pickup in ACCEPTED and to dropoff after pickup. Terminal, stale-epoch and mismatched-sequence snapshots are hidden. API tests used synthetic later states without adding dispatch or GPS endpoints.

Cancellation reloads account, role and revocation state on every transaction attempt. The scoped read checks ownership before disclosing state or version. The conditional update includes ownership for customers, PENDING status, expected version, epoch, false active flag, null partner and null offer expiry. A reverse reservation on a partner also prevents cancellation. The update increments version and assignmentEpoch, preserves trackingSeq, clears a stale snapshot and appends the actor, server time, previous state and optional reason. It inserts one DELIVERY_CANCELLED notification addressed to the customer at the new version. MongoDB commits both documents with majority write concern. The route returns only after commit.

A current-version request for a terminal transition fails with 409. A legal reserved transition requiring release gets 503 until Days 12–13. The Day 10 transition table and later per-order queue must keep the service's authorization and conditional write inside the transaction. A future queue must also reauthorize on dequeue and publish after commit. An in-flight mutation can complete if logout follows its last successful authorization check.

## Live Atlas and loopback evidence

The dedicated command used the existing private configuration, the production startServer router composition and a loopback listener. The test bound five run-owned model collections, verified their indexes and privately provisioned five synthetic users. Authentication used real login, bcrypt, signed JWTs and the persistent revocation store. A separate HTTP smoke exercised the ordinary startup prerequisites against the development database.

| Check | Observed result |
|---|---|
| Four concurrent identical creates | Four 201 responses with one ID. MongoDB contained one order, one initial history entry and zero notifications. Both GeoJSON pairs matched the inputs. |
| Two different payloads, one customer and key | One 201 and one 409 IDEMPOTENCY_CONFLICT. One stored document retained the winning payload. |
| Two customers, same key | Two distinct orders. Each list and total included only that customer's orders. |
| Deterministic listing and private detail | Equal timestamps sorted by descending ID. Status filter with zero matches returned an empty page. Owner/admin detail succeeded. Foreign and missing reads and cancellations returned the same 404 code/message. |
| Three concurrent cancellations at version zero | One 200 and two 409 VERSION_CONFLICT responses. Exactly one added transition and one notification. Final state CANCELLED, version 1 and epoch 1. Original create replay returned 201 with that same current DTO. |
| Notification write failure | A duplicate notification fixture forced the transaction to abort. The order remained PENDING at version 0 with its original single history entry. |
| Admin cancellation | Admin cancelled a separate customer's order. History recorded the admin and the notification addressed the customer. |
| Reserved assignment fixtures | Current partner detail excluded live GPS and the former partner's history. Former partner detail returned 404. Deferred cancellation preserved the reservation, version, snapshot and order state. A mismatched reverse reservation denied detail. |
| Revocation and serialization | A revoked customer bearer received 401 on detail and create. Five actual response envelopes passed PowerShell Test-Json against the corresponding OpenAPI success schemas, including an active owner snapshot. Logs passed field and sensitive-value checks. |
| Before and after cleanup | Four fixture orders and three notification rows before cleanup, including the deliberately injected collision row. Dropped only the five collections successfully created by this run and independently confirmed their absence in the Atlas catalog. |

## Commands and results

PowerShell commands ran from the project root. Runtime selection for this shell was `$env:Path=(Split-Path (fnm exec --using 22.23.5 node -p "process.execPath"))+';'+$env:Path`.

| Exact command | Exit | Outcome |
|---|---:|---|
| `node --version` | 0 | v22.23.5 |
| `npm.cmd --version` | 0 | 11.4.1 |
| `npm.cmd ci` | 0 | Clean workspace install, 395 added, 404 audited |
| `npm.cmd run contracts:check` | 0 | OpenAPI lint and 15 examples passed. 27 operations, 7 socket events, 9 states and 17 transition rules. |
| `npm.cmd run format` | 0 | Formatted implementation and tests |
| `npm.cmd run lint` | 0 | Both workspaces passed |
| `npm.cmd run format:check` | 0 | All configured files passed |
| `npm.cmd test -w server -- tests/orders.test.js` | 0 | 34/34 focused Day 8 cases |
| `npm.cmd test` | 0 | 1 client plus 156 server tests. All 123 previous and 34 new cases passed. |
| `npm.cmd run build` | 0 | Vite built 14 modules, server syntax checks passed |
| `npm.cmd audit` | 0 | Zero reported vulnerabilities |
| `npm.cmd ls --all` | 0 | Workspace tree resolved |
| `npm.cmd run db:verify` | 0 | Existing six collections and 24 indexes verified on the Atlas development replica set, MongoDB 8.0.40-patch-1d3ae863dea |
| `npm.cmd run test:db` | 0 | DB model, index and transaction checks passed, including cleanup of six collections |
| `npm.cmd run test:auth:db` | 0 | Authentication/provisioning regression and cleanup of three collections passed |
| `npm.cmd run test:security:db` | 0 | Role/ownership, cross-process revocation, revocation TTL, outage and log checks passed. Four collections cleaned. |
| `npm.cmd run test:orders:db` | 0 | Live races, transaction rollback, authenticated smoke, schema validation and cleanup results above |
| `npm.cmd run test:db:ttl` | 0 | Atlas removed an eight-day-old location fixture, retained its fresh control and confirmed cleanup |
| `node --env-file=server/.env server/scripts/http-smoke.js` | 0 | Health 200, ready 200, unmapped 404, then ready 503 and health 200 after controlled disconnect. Shutdown passed. |
| `git diff --exit-code HEAD -- docs/contracts package-lock.json` | 0 | All four catalogs, checker and root lock match the clean starting commit |
| `git check-ignore -- client/.env server/.env` and `git ls-files -- client/.env server/.env` | 0 each | Both real env files ignored and untracked |
| `git diff --check` and `git diff --cached --check` | 0 each | Working-tree and staged whitespace checks passed |
| `git status --short --untracked-files=all` and `git diff --cached --name-status` | 0 each | New files reviewed separately. No staged changes. |

Hosted CI, Docker, browser E2E, deployment and production-scale load were unrun. The Atlas suites and both TTL checks ran. No persistent demo accounts were created.

## Changed files and backend layout

| Directory | Files and purpose |
|---|---|
| Root | README.md and CHANGELOG.md document the feature. package.json exposes the order integration command. |
| server | package.json defines the fixture runner |
| server/src | app.js sets no-store on order responses. server.js composes auth and order routers. |
| server/src/auth, server/src/middleware | authorization.js shares fresh identity resolution. errors.js maps version, idempotency and database failures. |
| server/src/orders | New routes.js, validation.js, idempotency.js, service.js and serialization.js own the HTTP, canonicalization, persistence and DTO boundaries. |
| server/tests | New orders.test.js and orders.integration.js cover offline behavior, real races and the loopback API smoke. |
| docs | API.md, ARCHITECTURE.md, DATABASE.md, DEBUGGING.md, IMPLEMENTATION.md, OPERATIONS.md, PROGRESS.md, SECURITY.md, SETUP.md, STATE_MACHINE.md, TESTING.md, TRACEABILITY.md and this DAY_08_REVIEW.md |

## Interview guide

| Concept | What it means for this project and what can go wrong | Verification |
|---|---|---|
| CRUD | Create, read, update and delete describe record operations. Cancelling updates an order and preserves its audit history. Deleting it would lose that history. | HTTP create, final detail and persisted history after cancellation. |
| REST resources | /orders represents a collection and /orders/{id} identifies one order. Express handlers enforce each operation's role and response shape. Mixing them can grant unintended access. | The production router served the four approved operations and live success DTOs passed schema validation. |
| Idempotency | Retrying one intended delivery may repeat a request after a lost response. The server must avoid creating a second delivery. | Four simultaneous requests returned one ID and one stored order. |
| Idempotency-Key | A client assigns an opaque key to one intended creation and reuses it for retries. Scoping it by customer prevents collisions between users. | One key shared by two customers produced two independent rows. Missing, repeated and invalid-length headers failed offline. |
| Canonical hashing | Fixed field order and normalized addresses allow equivalent JSON to have one fingerprint. Omitting an order-affecting field would let changed content replay silently. | Tests reordered point keys, varied every creation field and distinguished absent from empty notes. |
| SHA-256 and bcrypt | SHA-256 gives a repeatable fingerprint for order content. Password verification requires bcrypt's salt and work factor. A salted order fingerprint would change per attempt. A fast password digest would make guessing cheap. | Fingerprint equivalence tests, existing bcrypt tests and real logins passed. |
| Compound unique index | MongoDB enforces uniqueness of the pair customerId and createKey. Individual fields may repeat. | Index verification plus same-customer and cross-customer races. |
| Race condition | Requests can both arrive before either sees a previous write. A prior application lookup alone cannot elect a winner. | Simultaneous matching and conflicting creates used the real MongoDB constraint. |
| Duplicate recovery | An expected duplicate triggers a scoped majority read and hash comparison. Treating every duplicate as a replay could conceal a different constraint failure. | Tests distinguished key patterns, conflict, missing winner, malformed fingerprint and unreadable winner. Atlas preserved the winning payload. |
| GeoJSON ordering | External JSON names latitude and longitude. MongoDB Point coordinates put longitude first. Swapping valid numbers can locate a delivery in the wrong place. | Tests rejected reversed out-of-range values and Atlas readback checked both stored pairs. |
| Pagination and filtering | A page returns a bounded subset. The same customer and status predicate must drive both items and total or counts can leak another user's activity. | Checked filtered totals, empty page, default values, maximum limit and unknown query fields. |
| Stable sorting | Orders can share a creation timestamp. A unique second sort key gives ties a deterministic order on a fixed dataset. | Two same-time Atlas rows appeared on successive pages in descending ID order. |
| Ownership and IDOR | Guessing a valid order ID cannot grant access. The server scopes by the verified identity and hides whether a foreign record exists. | A second customer received identical public errors for missing and foreign detail/cancel. A former partner could not read a successor's order. |
| DTOs | Explicit public fields separate the wire object from persistence metadata. Serializing a raw model could expose hashes or a private location. | Exact schema checks, null snapshot tests and role-specific history assertions. |
| Optimistic concurrency | An action includes the version the caller saw. If someone else already changed the order, the server rejects the stale action. | Three same-version cancellations yielded one success and two version conflicts. |
| Lifecycle version | Each committed transition advances the version once. Duplicate history or multiple increments would misrepresent the lifecycle. | After the race, version was 1 with one cancellation entry. Create replay returned the updated state. |
| Atomic conditional update | The database changes a row only when all guard fields match at write time. Reading PENDING and saving later without guards could overwrite a reservation. | Tests checked the update predicate, stale state and committed row count. An injected notification failure also proved cross-document rollback. |
| Reserved-order release | A reserved cancellation must coordinate the order, partner availability, epoch and recipient notifications. Partial release could leave the partner busy or leak tracking. | Day 8 verified rejection without changes to the reserved fixture. Full release and races await Days 12–13. |

## Acceptance and next milestone

- G1 accepted by the maintainer. G2 remains in progress.
- FR-03/T06 verified locally through the production routes and Atlas.
- FR-02/FR-04 and T04/T07 have evidence for customer list/detail, foreign versus missing, and current/former partners. History, other list endpoints and socket cases remain open.
- T11 covers only PENDING cancellation and its conflict paths. The full state matrix and reserved release remain open. The durable cancellation notification supplies partial FR-13 evidence.
- No known Day 8 blocker. Deep-page performance and production-scale races remain unmeasured.

Suggested commit: `feat(orders): implement idempotent customer orders and pending cancellation`.

The next separately authorized slice is Day 9 partner availability, profile and fresh consent-based idle fixes. Day 8 ends here.
