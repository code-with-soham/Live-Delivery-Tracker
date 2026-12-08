# Day 9 review · Partner availability and idle GPS

December 8, 2026 · Verified locally for T08 and T09 REST · FR-05 and G2 in progress

The existing identity operation returns the signed-in partner’s own profile. Two new handlers implement the approved availability and idle operations. An unreserved partner can opt in with a current fix, refresh their position and withdraw. One Atlas document holds the latest idle fix. Customers receive no idle location. The 157 previous offline cases and 43 new ones passed. Live tests verified conditional persistence, cleanup and the restart floor. Starting revision was clean Day 8 HEAD `19849df`.

## HTTP and privacy

All paths use the [OpenAPI v0.3.0](contracts/openapi.json) bearer flow, no-store and a 200 success envelope `{ok:true,data}`. [Error mapping](API.md#partner-rest-operations) uses fixed messages.

| Route | Operation | Body | data |
|---|---|---|---|
| GET /api/v1/auth/me | get_auth_me | None | {user, partnerProfile} |
| PATCH /api/v1/partners/availability | patch_partners_availability | {isOnline:true, consent:true, fix} or {isOnline:false} | Partner |
| POST /api/v1/partners/location/idle | post_partners_location_idle | Fix | GPSAck {receivedAt, trackingSeq:null} |

- User exposes id, name, role and isActive. Partner exposes id, userId, name, vehicleType, isOnline, isAvailable, nullable activeOrderId and nullable lastLocationAt. Response dates are ISO UTC. Other roles get a null profile on their own GET and 403 on writes. A missing required profile returns 503 and remains missing.
- Fix contains finite numeric latitude, longitude, accuracy and integer timestamp, with optional nullable numeric speed. Accept only these names. Clients cannot set ownership, assignment, eligibility, role or server timestamps.
- New accounts have no consent or point. Going online sets both flags true and records consent. Repeating online during consent preserves consentAt and sample ordering. An idle update requires online status, consent and no reservation. Acceptance sets availability true. A reservation blocks online, offline and idle without touching the order.
- Offline clears both flags, consent, location, accuracy, sample and location receipt. Only the acceptance floor survives among the GPS timestamps. A new opt-in needs a new valid fix. A stale point is excluded from dispatch even if the flags remain true.
- Logs use fixed categories and safe request metadata. The live suite checked keys and scanned for fixture credentials, IDs, bearer, backend secrets and exact coordinates. Neither Partner nor GPSAck includes the point.

## Time and admission

The [GPS catalog v0.2.0](contracts/gps-policy.json) supplies policy numbers. [REALTIME](REALTIME.md) defines ordering, payload limits, consent baselines and speed calculation. [OpenAPI](contracts/openapi.json) supplies the Fix schema.

| Rule | Accepted boundary and source |
|---|---|
| Coordinates | Latitude −90 through 90, longitude −180 through 180 inclusive. Reuse model validation. A measured zero pair is valid. Unknown position is absent. |
| Sample timestamp | Nonnegative safe integer epoch ms. From server time minus 30,000 ms through plus 10,000 ms inclusive (maxSampleAgeMs, maxFutureSkewMs). |
| Accuracy | 0 through 250 m (maxAccuracyMeters). |
| Speed | Reported and implied speed at most 55 m/s (maxSpeedMetersPerSecond). Reported speed must be nonnegative. Divide Haversine metres by elapsed device seconds with no extra accuracy allowance. |
| Ordering | A sample must be strictly newer than lastSampleAt in this consent period. Equal or older samples within the time window give STALE_SAMPLE. |
| Acceptance | At least 2,500 ms since lastGpsAcceptedAt (serverMinIntervalMs). Exactly 2,500 passes. |
| Attempts | 30 per authenticated partner in a rolling minute (attemptLimitPerMinutePerPartner). A charge expires at 60,000 ms. |
| Request size | 4 KiB for these two writes under REALTIME. The ordinary JSON ceiling remains 20 KiB. |
| Dispatch | Age 0 through 120,000 ms from lastLocationAt (dispatchFreshnessMs). The separate 30,000 ms staleAfterMs applies to future tracking display. |

The service takes a server clock reading after rechecking identity and before the conditional write. That instant becomes lastLocationAt, lastGpsAcceptedAt and the idle acknowledgment time. Device time only supplies lastSampleAt. Server clocks must be synchronized. An allowed small future skew can delay the next strictly newer sample. Rejection never refreshes accepted metadata. No claim of spoof-proof positioning is made.

The listener creates one synchronous attempt counter keyed by authenticated profile across all sessions. A monotonic clock drives pruning on access and by timer. At most 4,096 keys are retained as an implementation memory bound. New keys fail closed at capacity until expiry. Both routes charge parsed fix attempts before schema checks, including malformed fields. Strict offline skips that budget so exhausted attempts cannot prevent withdrawal. The general 120 requests/minute/IP limit still applies. GPS throttling returns 429 with Retry-After rounded up to seconds.

Restart resets local counters. The database preserves the acceptance floor, including across offline. Future active REST and Socket.IO ingestion must charge this same instance and guard the same durable floor. Changing transports must never grant a second allowance. Browser pacing (3 s minimum, 10 m movement or 15 s heartbeat) remains future work.

## Write safety

The server resolves current role and ownership from the bearer and database, reads the profile on the primary and refreshes identity including revocation at the mutation boundary. A single majority-acknowledged conditional update matches profile _id and userId, null activeOrderId and the observed isOnline, isAvailable, consentAt, lastSampleAt, lastGpsAcceptedAt, lastLocationAt and updatedAt. GeoJSON, accuracy, clocks and flags commit together. A lost comparison triggers one diagnostic read. No fix is automatically retried across a state change.

Offline matches owner and no reservation, so an intervening accepted idle fix can still be cleared. If withdrawal commits first, an old idle comparison cannot restore the point. No operation can recall a write that committed before withdrawal. Logout blocks subsequent checks but may race a write already past its final user/session check.

The reusable dispatchEligible predicate requires online and available, no active order, valid consent at or before receipt, a valid Point and accuracy, and fresh server receipt. Day 11 can use the existing 2dsphere index to find candidates. Day 12 must recheck and conditionally reserve the partner in the same replica-set transaction as the order. There is no assignment writer or order queue in this slice.

## Live evidence

On isolated development Atlas, the suite provisioned one synthetic partner privately and used loopback Express login and GET. The listener used a controlled GPS clock. MongoDB writes, authentication and HTTP were real. The attempt clock ran independently.

| Check | Observed result |
|---|---|
| T08 profile and consent | No initial consent or point. Idle 403, missing consent 400, injected ID 400. Online 200 with longitude-first GeoJSON, matching accuracy and clocks. |
| T09 timing and recovery | 2,499 ms gave 429 and 2,500 ms gave 200. The listener and MongoDB connection restarted in the same Node process. Early retry still gave 429. Equal and older samples failed, future and poor samples failed, and the entire accepted document stayed unchanged. Repeat online preserved consent. |
| Two competing samples | In the observed first run, one 200 and one 429 RATE_LIMITED. The stored timestamp matched the winner. A newer winner may instead make the older loser stale. |
| Withdrawal versus idle | First run gave offline 200 and racing idle 403. Subsequent idle returned 403. The suite also permits idle committing first and requires the same cleared final state with the last committed rate floor. |
| Eligibility | Eligible at 120,000 ms, excluded at 120,001 ms. A new fix restored eligibility. |
| Controlled reservation | Concurrent online, offline and idle each returned 409 PARTNER_BUSY. The reserved profile and control order were unchanged. Zero history and zero notifications. This tests an existing reservation. A simulated predicate miss also covers an intervening reservation offline. |
| Session and privacy | Logout 200, next write 401. Safe log assertions passed. PowerShell Test-Json validated 26 sampled success and error responses per run. |
| Cleanup | Both partner runs exited 0. Each tracked only six successfully created UUID-prefixed fixture collections, dropped those six and independently checked listCollections for absence. No persistent account or project data was modified. |

## Verification record

Commands ran from the repository root under the pinned Node environment. Each row records the exit code for the command shown.

| Command | Exit | Outcome |
|---|---|---|
| `node --version` | 0 | v22.23.5 |
| `npm.cmd --version` | 0 | 11.4.1 |
| `npm.cmd ci` | 0 | 395 packages added, 404 audited |
| `npm.cmd run contracts:check` | 0 | OpenAPI lint, 15 examples, 27 REST operations, seven socket events, nine states and 17 transition rules |
| `npm.cmd run format` | 0 | Applied repository formatter |
| `npm.cmd run format:check` | 0 | Formatting passed |
| `npm.cmd run lint` | 0 | Both workspaces passed |
| `npm.cmd test -w server -- tests/partners.test.js` | 0 | 43/43 |
| `npm.cmd test` | 0 | 199 server and one client passed, 200/200 |
| `npm.cmd run build` | 0 | Vite built 14 modules and server syntax checks passed |
| `npm.cmd audit` | 0 | Zero reported vulnerabilities |
| `npm.cmd ls --all` | 0 | Dependency tree resolved |
| `npm.cmd run db:verify` | 0 | Atlas replica set, six collections and 24 indexes |
| `npm.cmd run test:db` | 0 | Model constraints, transaction commit and rollback, six fixture collections cleaned |
| `npm.cmd run test:auth:db` | 0 | Six groups passed, three fixture collections cleaned |
| `npm.cmd run test:security:db` | 0 | Persistent revocation, TTL and missing-index denial, four fixture collections cleaned |
| `npm.cmd run test:orders:db` | 0 | Four identical 201s produced one order. Conflicting creates gave 201/409. Cancellations gave 200/409/409 with one notification. Rollback and five schema checks passed. Five fixture collections cleaned. |
| `npm.cmd run test:partners:db` | 0 | Two runs passed, see live evidence |
| `npm.cmd run test:db:ttl` | 0 | Expired fixture removed, fresh fixture retained, cleanup passed |
| `node --env-file=server/.env server/scripts/http-smoke.js` | 0 | Health and ready 200, unknown 404, disconnected ready 503 and health 200, shutdown passed |
| `git diff --exit-code HEAD -- docs/contracts package-lock.json` | 0 | Four catalogs, checker and root lock unchanged |
| `git check-ignore -- client/.env server/.env` | 0 | Both ignored |
| `git ls-files -- client/.env server/.env` | 0 | Neither tracked |
| `git diff --check` | 0 | No whitespace errors |
| `git diff --cached --check` | 0 | No staged whitespace errors |
| `git diff --name-status` | 0 | 23 modified files |
| `git diff --cached --name-status` | 0 | Nothing staged |
| `git ls-files --others --exclude-standard` | 0 | 11 new files |
| `git status --short --untracked-files=all` | 0 | 34 changes, all unstaged |

A separate read-only check found no trailing whitespace or conflict markers in the 11 new files and resolved 129 local link paths across the 16 changed documents.

A local read-only scan checked all three built client assets for configured backend secret values and the test fixture coordinates. No matches were found. The scan covers those values only.

## File inventory and backend layout

Changed files are relative to the repository root. The package manifests add only the integration script.

```text
package.json
server/
  package.json
  src/
    app.js, server.js                       HTTP limits, caching and composition
    auth/service.js                         shared profile projection
    middleware/errors.js                    safe GPS and reservation errors
    orders/serialization.js                 shared distance calculation
    gps/                                    new
      admission.js, distance.js, policy.js
    partners/                               new
      routes.js, validation.js, service.js, serialization.js
  tests/
    fixtures/openapi.js                     new shared response checker
    orders.integration.js                   reuse response checker
    partners.test.js, partners.integration.js   new
```

Documentation changed in README.md, CHANGELOG.md and docs/{API,ARCHITECTURE,DATABASE,DEBUGGING,DECISIONS,IMPLEMENTATION,OPERATIONS,PROGRESS,REALTIME,SECURITY,SETUP,TESTING,TRACEABILITY}.md. This review is new. Historical reviews remain intact.

## Interview guide

| Concept | Example and risk | Evidence |
|---|---|---|
| 1. GPS coordinates | A device estimates a position with two angular measurements. Inventing a default point could dispatch a rider thousands of kilometres away. | A new Atlas profile had no point. Offline tests allowed a real zero pair. |
| 2. Latitude and longitude | Latitude measures north or south, longitude east or west. Swapping them can put a rider on another continent. | Boundary cases and independent database reads checked order. |
| 3. GeoJSON Point | MongoDB stores a Point as a type plus [longitude, latitude]. Accepting arbitrary arrays would make client conventions ambiguous. | Strict Fix tests rejected malformed shapes and Atlas showed the expected pair. |
| 4. 2dsphere | A spherical spatial index supports later distance queries on Earth. A plain numeric sort cannot find the closest rider reliably. | Index verification passed. Nearby search is deferred. |
| 5. Two clocks | A device can sample before a network delay. Server time decides receipt freshness so advancing a phone clock cannot bypass throttling. | The integration test stored distinct sample and receipt times. |
| 6. Accuracy | Accuracy estimates uncertainty in metres. A very uncertain point can make the wrong rider appear closest. | Inclusive bounds passed and a poor fix left the document unchanged. |
| 7. Freshness | A rider can remain online after losing signal. Excluding old receipts prevents dispatch to a previous position. | The 120-second boundary and fresh recovery passed. |
| 8. Consent | Signing in identifies a rider. They opt into collection when going online. Retaining a withdrawn point would risk disclosure. | Missing consent failed and withdrawal removed the point. |
| 9. Online and available | Online describes operating status. Availability describes capacity for work. A busy rider may remain online. | The controlled reservation could not be made available by PATCH. |
| 10. Idle and reserved | An idle rider has no active reservation. A reserved rider already has an order claim even before tracking starts. | All three reserved writes returned 409. |
| 11. Sampling and limits | A phone chooses when to send. The server independently bounds attempts and accepted writes because clients can ignore pacing. | Offline rolling-window tests and live 2,499/2,500 ms checks passed. |
| 12. Network reordering | A delayed earlier sample might arrive last and move a marker backward. | Older arrivals failed without replacing the accepted point. |
| 13. Monotonic floors | Within a consent period the device sample time must increase. Replaying the same fix cannot make it fresh again. | Duplicate and older samples failed. Repeated online retained the baseline. |
| 14. Conditional updates | MongoDB compares the expected state at write time. A stale read alone could overwrite withdrawal. | Guard inspection and the live withdrawal race passed. |
| 15. Concurrent fixes | Two requests may read the same previous time. Only one can update that exact baseline. | Atlas persisted the winning sample and denied its competitor. |
| 16. Memory and persistence | Rolling counters cheaply bound work. A durable timestamp prevents a restart from immediately admitting another fix. | Counter expiry and capacity passed offline. The acceptance interval survived listener and DB reconnection. |
| 17. Shared transports | Separate socket and REST budgets would let one rider double their allowance. | Two REST paths and simulated callers shared one counter. No socket ran. |
| 18. Idle and order tracking | An idle fix has no customer or order audience. Writing a trail would leak availability movements. | Control order unchanged, null tracking sequence in the ack and no history. |
| 19. Assignment recheck | A rider may withdraw between search and selection. A transaction must verify eligibility again before claiming the rider and changing the order together. | Existing reservation denial and transaction primitives passed separately. The assignment race remains unverified. |

## Acceptance and stopping point

- [x] T08 and T09 REST behavior, consent clearing, validation, rate boundaries and safe DTOs verified.
- [x] Real Atlas contention, restart floor, freshness, denial after revocation and fixture cleanup verified.
- [x] Prior regressions, contracts, dependencies, build, TTL, HTTP probes and index inventory checked.
- [ ] FR-05 still needs T27 browser permission and geolocation. G2 remains in progress.

No known Day 9 blocker. Hosted CI, Docker, browser and physical GPS testing were not run. The local run used Atlas and a controlled GPS clock. There was no production load test, full process restart for the partner suite, live assignment race, active tracking or Socket.IO test. No deployment, commit or push.

Suggested commit — `feat(partners): implement availability consent and secure idle GPS ingestion`

Next bounded proposal, pending authorization — Day 10 state machine and admin list APIs with table-driven T11 transition tests. No Day 10 implementation started.
