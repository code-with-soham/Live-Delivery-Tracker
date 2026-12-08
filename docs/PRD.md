# Product Requirements Document — Live Delivery Tracker

**Contract versions** · REST v0.3.0 · State, GPS and socket catalogs v0.2.0


## Product brief
Simulate the core dispatch and location-tracking experience of a courier platform. Customers create demo deliveries, operations admins match them with nearby available partners, partners accept and share foreground GPS, and customers follow their assigned delivery in near real time. The product demonstrates real engineering: geospatial queries, concurrent reservation, role/ownership controls, lifecycle integrity, reliable recovery and graceful failure. It is not a commercial marketplace or emergency tracking service.

**Audience:** customer sending a parcel; partner completing a job; dispatcher managing orders and capacity. **Primary job-to-be-done:** know where a consenting assigned partner is during a delivery, and know when tracking data is unreliable. **Success scenario:** three separate accounts complete one delivery, a concurrent dispatch cannot double-book, reconnect restores the latest committed snapshot, and another customer cannot view it.

## Scope / priorities
P0 release blockers: auth, RBAC, partner consent/availability, order creation/history, nearby search/assignment, state machine, GPS validation/room isolation, live map, terminal cleanup, stale/reconnect, core tests. P1 required portfolio polish: durable notifications, seven-day trail, simulator, robust UI, deployment or reproducible local demo, operational diagnostics. P2 post-release: road routing/traffic ETA, native background app, proof of delivery, push, redis adapter, multi-region. No payments, real ordering, geocoding dependency, automatic allocation without admin, background tracking promises, or route optimization.

## Roles and flows
Customer: log in (registration available in isolated dev/test), create order using typed address labels + map-selected coordinates, see own orders, cancel only PENDING/ASSIGNED, see assignment status, live GPS only in ACCEPTED/PICKED_UP/IN_TRANSIT/ARRIVING, view historical order-specific trail for up to seven days; never see idle partner GPS. Partner: log in (registration available in isolated dev/test), explicitly go online with consent and fresh position, share idle fixes for dispatch only; accept/reject assignment; progress state; view own historical jobs (subject to current association); offline only with no reserved order. Admin: seeded login; view users/partners/orders, dispatch nearby available partner manually or automatically (nearest within selected radius), unassign before pickup per state rules, monitor active orders. Admin never impersonates partner or submits their GPS.

## Functional requirements
| ID | Priority | Requirement | Acceptance condition |
|---|---|---|---|
| FR-01 | P0 | Register customer/partner in isolated dev/test, use seeded private-demo accounts, login all roles, retrieve current identity | Admin role rejected at registration; duplicate email 409; password hash not serialized; partner profile created transactionally |
| FR-02 | P0 | Enforce REST and socket role + resource ownership | Customer B cannot read/cancel/join A; wrong partner cannot emit; expired/deactivated sessions rejected |
| FR-03 | P0 | Create a delivery from valid pickup/dropoff pins and address labels | Server derives owner; order PENDING; history initialized; duplicate idempotency key returns same order |
| FR-04 | P0 | List/detail own orders; admin list/filter; partner active/history | Pagination bounded; no unauthorized fields; empty lists valid |
| FR-05 | P0 | Online/offline and idle location | Consent + good fresh fix required to become eligible; idle GPS not exposed to customer; no offline while reserved |
| FR-06 | P0 | Find nearest available fresh partners | 2dsphere verified; radius 5km default, max 20km; sorted; exclude busy/offline/stale/poor fixes |
| FR-07 | P0 | Assign partner manually or nearest | Concurrent order/partner attempts never double-assign; all linked writes and notifications commit or roll back |
| FR-08 | P0 | Enforce nine-state lifecycle | Only actor-specific transitions in STATE_MACHINE; invalid transitions return 409, terminal immutable |
| FR-09 | P0 | Partner shares foreground GPS | Valid active ownership, epoch, timestamps, accuracy, rate, speed; persist before room broadcast; idle path distinct |
| FR-10 | P0 | Secure live customer/admin tracking | Authorized room only; ASSIGNED shows status not GPS; terminal/reject clears marker and evicts; no cross-order leakage |
| FR-11 | P0 | Recover reconnect and stale data | Join snapshot from DB; monotonic version checks; stale at >30s; no buffered old GPS after reconnect |
| FR-12 | P0 | Responsive Leaflet map and workflow UI | Stable map instance, accessible status/controls, follow toggle, pickup/drop pins, straight-line distance labeled |
| FR-13 | P1 | Persist notifications | Committed state changes generate deduplicated recipient records; list unread/mark read; reconnect fetch |
| FR-14 | P1 | Keep limited order-specific trail | Sample first point then >=20m and >=10s; 7-day TTL and read cutoff; completed/cancelled/failed historical policy explicit |
| FR-15 | P1 | Deterministic simulator | Synthetic route with plausible speed; negative cases; uses normal auth/validation; no bypass in prod |
| FR-16 | P1 | Reassign before pickup, recover expired offer | Admin unassign/reassign ASSIGNED or ACCEPTED via permitted rules; timeout 120s for ASSIGNED; no post-pickup reassignment |
| FR-17 | P1 | Deployment and demo documentation | Clean clone setup, one supported local replica-set demo, optional HTTPS cloud smoke, known limits documented |
| FR-18 | P1 | Operational visibility | Health/readiness, redacted metrics, failure alerts, no secrets/raw GPS; explicit single-process limitation |

## Nonfunctional requirements and measurable targets
Targets are acceptance proposals, not measured results. Healthy local test profile: single backend, replica set, 20 simulated active partners, 40 viewer sockets, one fix/3s, 10 min, warm service, record machine and network. NFR-01: p95 server receipt-to-emit <=500ms and viewer receipt <=1s (measure separately; do not promise internet latency). NFR-02: 0 cross-order GPS disclosures and 0 double assignments in 100 concurrent race repetitions. NFR-03: reconnect snapshot within 5s on warm healthy service; stale warning within 1s of 30s threshold; cold start excluded and recorded. NFR-04: bounded HTTP body 20KB, paginated responses <=100 items, trail <=500 per page; GPS rate floor 2.5s across socket/REST. NFR-05: keyboard access, visible focus, text equivalents for map info, mobile 360px minimum target, reduced-motion support. NFR-06: secrets absent from logs/repo, UTC timestamps, 7-day trail retention, terminal live location hidden. NFR-07: automated lint/unit/integration/E2E security gates and fresh clone reproducibility; line coverage target 80% for domain services, not a substitute for invariant tests.

## Product metrics
Track order completion ratio (synthetic/demo), dispatch success/no-candidate/conflict rates, GPS accepted/rejected reasons, p50/p95 GPS latency, stale/reconnect recovery, and security negative-test pass rate. Do not log exact locations or identity in analytics. Publish measured values only with date/environment. No engagement surveillance.

## Acceptance / release
All P0 + P1 above implemented and verified or explicitly waived by maintainer (security/consistency cannot be waived). Three-role E2E + unauthorized observer + race/restart tests; 7-day TTL index and application cutoff verified; no critical security defect; README reproducible, sample synthetic data, accessible UI, demo script. See TESTING and TRACEABILITY. Proposed baseline must be reviewed before D3. No live production claims or paid dependencies implied.

The approved Day 7 amendment extends FR-01 and FR-02 with session-specific server logout. After an acknowledged logout, a copied bearer from that session must fail a protected request across process restarts. Other active sessions keep their existing expiry. Existing users sign in again at the v0.3.0 cutover. [Decision](DECISIONS.md)
