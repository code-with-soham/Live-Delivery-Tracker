# Day 10 review · Delivery lifecycle and operational queries

December 8, 2026 · Clean starting revision `9b07631` · G2 in progress

All 17 approved rules passed policy tests. One production transition commits today, PENDING → CANCELLED. Admins can read order summaries and global status counts, safe partner profiles and users. The three admin lists follow the D10 roadmap and [OpenAPI](contracts/openapi.json). The broader FR-04 range includes partner-facing reads, but the D10 deliverable lists only the state machine and admin lists. Partner active and history endpoints remain pending. No new reservation, assignment, tracking or recovery operation is callable.

## Transition matrix

[Catalog v0.2.0](contracts/state-machine.json) defines exactly nine states. PENDING is initial. ASSIGNED reserves a partner without enabling live tracking. ACCEPTED, PICKED_UP, IN_TRANSIT and ARRIVING are reserved and live. PICKED_UP starts parcel custody. DELIVERED, CANCELLED and FAILED are terminal with no outgoing edges. Failure after pickup requires external custody resolution. Availability is independently recorded on the partner.

Each ID is the one-based catalog position and the name of an executed T11 test in [transitions.test.js](../server/tests/transitions.test.js). The last column distinguishes the tested policy from implemented production execution. All release rows invalidate the epoch, clear the snapshot, end the reservation and require customer and affected-partner notification. Assignment and ongoing transitions also target both parties. R02 targets only the customer. Only R02 currently persists these effects.

| T11 | State change | Operation | Permitted actors | Additional guards and effects | Notification type | Evidence |
|---|---|---|---|---|---|---|
| R01 | PENDING → ASSIGNED | assign | admin | Eligible candidate, below cap. Reserve, start 120 s offer, clear snapshot, advance epoch | ORDER_ASSIGNED | Policy |
| R02 | PENDING → CANCELLED | cancel | customer_owner, admin | No reservation in either direction. Clear snapshot, advance epoch | DELIVERY_CANCELLED | Policy + live |
| R03 | ASSIGNED → ACCEPTED | status | assigned_partner | Before expiry. Clear offer, enable live tracking | STATUS_CHANGED | Policy |
| R04 | ASSIGNED → PENDING | reject | assigned_partner | Clear offer, release and exclude partner | ORDER_RELEASED | Policy |
| R05 | ASSIGNED → PENDING | unassign | admin | Reason. Clear offer and release | ORDER_RELEASED | Policy |
| R06 | ASSIGNED → PENDING | expire | system | At or after deadline. Clear offer, release and exclude partner | ORDER_RELEASED | Policy |
| R07 | ASSIGNED → CANCELLED | cancel | customer_owner, admin | Clear offer and release | DELIVERY_CANCELLED | Policy |
| R08 | ACCEPTED → PICKED_UP | status | assigned_partner | Take custody, retain reservation | STATUS_CHANGED | Policy |
| R09 | ACCEPTED → CANCELLED | cancel | admin | Reason. Release before pickup | DELIVERY_CANCELLED | Policy |
| R10 | ACCEPTED → PENDING | unassign | admin | Reason. Release before pickup | ORDER_RELEASED | Policy |
| R11 | PICKED_UP → IN_TRANSIT | status | assigned_partner | Keep custody and reservation | STATUS_CHANGED | Policy |
| R12 | PICKED_UP → FAILED | fail | assigned_partner, admin | Reason. Release, manual custody resolution | DELIVERY_FAILED | Policy |
| R13 | IN_TRANSIT → ARRIVING | status | assigned_partner | Keep custody and reservation | STATUS_CHANGED | Policy |
| R14 | IN_TRANSIT → DELIVERED | status | assigned_partner | Confirm delivery and release directly | DELIVERY_COMPLETED | Policy |
| R15 | IN_TRANSIT → FAILED | fail | assigned_partner, admin | Reason. Release, manual custody resolution | DELIVERY_FAILED | Policy |
| R16 | ARRIVING → DELIVERED | status | assigned_partner | Confirm delivery and release | DELIVERY_COMPLETED | Policy |
| R17 | ARRIVING → FAILED | fail | assigned_partner, admin | Reason. Release, manual custody resolution | DELIVERY_FAILED | Policy |

Each row checks the destination, allowed and denied actors, expected version, history, immutable inputs and required effects. Owner rows include foreign customer denials. Partner rows check profile ownership and both reservation directions before revealing version conflicts. Every reserved row checks a stale server-captured epoch and broken reverse link. Reason-required rows reject missing reasons. Status rows require a target. R03 and R06 also check the expiry boundary. R01 covers the cap, rejection exclusion and eligibility. R02 includes the reverse reservation guard and database race.

The negative sweep enumerates 9 × 9 state pairs, four actor categories and seven operations. Additional cases cover invalid counters, unsupported operations, unknown states, terminal restrictions and custody. Catalog operation fail covers a future partner status request targeting FAILED and the admin failure operation. Only the internal worker capability can evaluate expiry. A JSON role cannot impersonate it.

## Evaluation and persistence

- **Source of truth.** [rules.js](../server/src/orders/rules.js) resolves approved edges directly and shares the assignment count with the Order model. [stateMachine.js](../server/src/orders/stateMachine.js) accepts trusted identity, order, operation, optional destination, expected version, reason, server time and relevant reservation context. It returns a proposed history entry and effect description without I/O. No counter on the input changes.
- **Disclosure.** A role outside the operation gets FORBIDDEN. Missing and foreign owner resources get NOT_FOUND before version checks. A stale version gives VERSION_CONFLICT before counting offers. An illegal state or target gives INVALID_TRANSITION. Execution mode rejects otherwise valid deferred edges with SERVICE_UNAVAILABLE. Current reserved cancellation therefore remains 503. Strict request schemas reject client-supplied actors, history and clocks.
- **Counters.** A committed lifecycle change adds one to version. Assignment and invalidation advance assignmentEpoch. Release history retains the departing association epoch. The order’s trackingSeq is untouched. Count only committed PENDING → ASSIGNED entries. Nineteen allow a twentieth offer. Twenty or more block another with ASSIGNMENT_LIMIT_REACHED. Cancellation is still permitted. Candidate selection, radius checks and transactional eligibility rechecks remain future work.
- **History.** Preserve the creation entry. Append from, status, operation, assignmentEpoch, changedBy, timestamp and applicable partnerId and note. System changes use null changedBy. A new assignment uses its incoming association epoch. A release uses the old one. This lets a future history reader pair segments without revealing the successor. Existing explicit detail projections remain in force.
- **Transaction.** [orderService.cancel](../server/src/orders/service.js) refreshes identity on each attempt, scopes the primary snapshot by owner or admin, checks the reverse reservation and evaluates the rule. The update matches ID, applicable owner, source status, expected version, epoch, no partner, inactive reservation and no offer. It increments version and epoch, clears latestLocation, appends one entry and inserts one notification in the same session. The service resolves only after commit. No external event runs in the retry callback.
- **Concurrency limit.** A pure result can go stale immediately. Future Day 12 writers need the same predicates inside transactions plus serialization. [Architecture](ARCHITECTURE.md) and [GPS policy](contracts/gps-policy.json) specify 32 waiting per order, 1,024 globally and 4,000 ms maximum wait. Reauthorize when work starts. Publish only after commit. No queue, reservation release or assignment race was implemented here.

## Admin API

All three GET operations require an active, non-revoked admin and return no-store. The existing authentication stack runs before strict pagination. Page defaults to 1, limit to 20, maximum limit 100. Unknown, repeated or operator-shaped fields and unsafe numeric offsets fail validation. [API reference](API.md#admin-list-operations)

| Path and operation ID | Query beyond pagination | Success data |
|---|---|---|
| /api/v1/admin/orders · get_admin_orders | optional status | orders page plus stats with all nine global counts |
| /api/v1/admin/partners · get_admin_partners | none | Partner page |
| /api/v1/admin/users · get_admin_users | optional role | User page |

Pages return items, page, limit and total. OrderSummary exposes id, customerId, nullable partnerId, pickupAddress, dropoffAddress, status, version, assignmentEpoch, createdAt and updatedAt. The filtered total comes from the global histogram. Directory results use descending ID. Order results use descending createdAt then descending ID. Partner exposes id, userId, name, vehicleType, isOnline, isAvailable, activeOrderId and lastLocationAt. User exposes id, name, role and isActive. Partner names are resolved in one bounded batch. Missing profile owners fail closed. No GPS points, history, email, password material or idempotency data appear in lists.

## Atlas evidence

The extended Day 8 harness uses the real Express listener, synthetic role accounts and five UUID-prefixed collections. It starts with four orders and inserts nine controlled summary fixtures to exercise all status filters. These records only exercise reads. No assignment endpoint was involved.

| Check | Actual result |
|---|---|
| Idempotency | Four identical 201s produced one order. Conflicting creates returned 201/409. A separate customer could reuse the key. |
| T04 ownership | Foreign and missing detail and cancellation returned the same 404 shape. Former partner and mismatched reverse reservation were denied. |
| T11 cancellation | Two owner requests and one admin request at the same version returned 200/409/409. One appended cancellation, one customer notification, original creation preserved, version and epoch 1, tracking sequence unchanged. Admin cancellation also succeeded separately. |
| Rollback | A preinserted notification forced a unique-key collision and HTTP 500. The order remained PENDING at version and epoch 0, one creation entry, sequence 0 and only the injected notification. |
| T07 operations | Nine filters matched independent database totals, global counts stayed constant, ties and page boundaries matched sorted IDs, empty pages and zero counts passed. User role filtering and partner projection passed. |
| Security | All three lists returned 401 without credentials and after admin logout, 403 for customer and partner. Log allowlist and credential, address and token probes passed. |
| Query plans | PENDING used status_1_createdAt_-1 and examined two documents. Unfiltered listing scanned 13 documents. Both sorted. These observations apply only to this small fixture. |
| Schemas and cleanup | 34 live responses passed Test-Json. Five successfully created collections were dropped and their absence independently verified via listCollections. |

Each list query has a five-second server deadline. The global histogram still reads across states. Page rows and counts are separate reads and can differ during concurrent activity. No production performance claim follows from this test.

## Interview guide

| Concept | Meaning, use and risk | Evidence |
|---|---|---|
| 1. Finite state machine | An order occupies one of nine named states. A closed set prevents arbitrary stages such as a client-invented success. | State enum compared with OpenAPI. |
| 2. States and transitions | ASSIGNED describes the present. Accepting an offer moves the order to ACCEPTED. Jumping straight to delivery would bypass pickup. | R03 and illegal pair sweep. |
| 3. Events and operations | Cancel is a request that can fail. A cancellation event would report a committed fact. Publishing early could announce a rolled-back change. | Notification collision rolled back the order. Realtime remains deferred. |
| 4. Transition tables | Each row says who may do what from which state. Separate rows let rejection and expiry have distinct consequences. | R04–R06 checked separately. |
| 5. Guards | Extra checks can block a valid edge. An expired offer must fail even before a worker notices it. | R03 and R06 at the exact deadline. |
| 6. Actor permissions | Only the current partner may accept. A customer cannot impersonate that rider. | Four actor categories per rule and wrong-profile checks. |
| 7. Terminal states | DELIVERED, CANCELLED and FAILED end the workflow. Reopening one could double-deliver a parcel. | All outgoing pairs denied. |
| 8. Invalid transitions | An admin cannot cancel after pickup. The parcel still needs a responsible custodian. | Post-pickup cancellation denied across three sources. |
| 9. Pure functions | Given the same snapshot, actor and time, evaluation returns a plan without writing. Hidden changes would make retries unsafe. | Each positive case compares inputs before and after evaluation. |
| 10. Separation of logic | HTTP validates, policy decides, the service commits and serializers limit disclosure. Combining them can bypass a check in another caller. | Direct policy, HTTP and database suites ran separately. |
| 11. Optimistic concurrency | A write succeeds only while its observed version still matches. Otherwise simultaneous requests could both append history. | One commit from three attempts. |
| 12. Lifecycle version | Version counts committed order changes. An old screen sending version 0 after cancellation cannot change version 1. | Two conflicts and a rollback at version 0. |
| 13. Assignment epoch | This number identifies one reservation period. A previous rider must lose authority after reassignment. | Stale epoch and broken association tests, plus former-partner denial. |
| 14. Tracking sequence | This number orders GPS updates. Advancing it on cancellation would imply a position that never arrived. | No sequence change on committed or aborted cancellation. |
| 15. Atomic mutations | The order update and notification share one transaction. A crash or failed insert must leave neither half committed. | Atlas duplicate-key rollback. |
| 16. Transactional notifications | An alert belongs to a particular recipient, order, version and type. Retries must avoid duplicate alerts. | One notification for the winning cancellation. |
| 17. Audit history | Append who changed what and when. Replacing old entries would erase assignment evidence. | Original entry compared directly and exactly one cancellation found. |
| 18. Table-driven testing | Apply the same checks to every catalog row. Handpicked happy paths can miss a rare actor or edge. | 17 named tests and a negative sweep across the complete input grid. |
| 19. Pagination | A dashboard reads a bounded page while keeping full counts. Page counts alone would misreport the backlog. | Checked nine filtered totals, stable ordering, empties and global stats. |
| 20. Concurrent assignment | Two dispatchers could both see an idle rider before either reserves them. The future transaction must recheck and claim the same profile. | Cap policy and existing uniqueness checks passed. Competing assignment writers remain untested. |
| 21. Custody and availability | A rider may be busy before taking a parcel. After pickup, failure needs manual resolution even if the reservation ends. | R08, R12, R15 and R17 checked as policy. No physical recovery was simulated. |

## Changed files and backend layout

```text
package.json                                    lifecycle integration script
server/
  package.json                                  workspace script
  src/
    admin/routes.js, admin/service.js           new list handlers and projections
    app.js, server.js                           no-store and route composition
    auth/resources.js                           shared actor and rule checks
    middleware/errors.js                        safe expiry and limit errors
    models/Order.js                             reused history counter
    orders/rules.js, orders/stateMachine.js      new rule lookup and evaluator
    orders/service.js                           transactional cancellation
  tests/
    admin.test.js, transitions.test.js          new offline tests
    orders.test.js                              retry and abort coverage
    orders.integration.js                       shared real HTTP harness
    lifecycle.integration.js                    new Atlas assertions
```

Updated README.md, CHANGELOG.md and docs/{API,ARCHITECTURE,DATABASE,DEBUGGING,DECISIONS,IMPLEMENTATION,OPERATIONS,PROGRESS,REALTIME,SECURITY,SETUP,STATE_MACHINE,TESTING,TRACEABILITY}.md. Added this review. Earlier review records remain unchanged.

## Verification record

Run from the repository root using the pinned runtime selected with fnm. All required commands below completed successfully. No failed verification required recovery.

| Command | Exit | Result |
|---|---|---|
| `node --version` | 0 | v22.23.5 |
| `npm.cmd --version` | 0 | 11.4.1 |
| `npm.cmd ci` | 0 | 395 packages added, 404 audited |
| `npm.cmd test` before editing | 0 | 199 server and 1 client passed |
| `npm.cmd run format` | 0 | Repository formatter applied |
| `npm.cmd run contracts:check` | 0 | OpenAPI valid, 15 examples and inventory checks passed. REST v0.3.0 has 27 operations. v0.2.0 catalogs retain seven socket events, nine states and 17 rules. |
| `npm.cmd run lint` | 0 | Both workspaces passed |
| `npm.cmd run format:check` | 0 | All matched files passed |
| `npm.cmd test -w server -- tests/transitions.test.js tests/orders.test.js` | 0 | 59/59 passed |
| `npm.cmd test -w server -- tests/transitions.test.js tests/admin.test.js tests/orders.test.js` | 0 | 76/76 passed |
| `npm.cmd test` after editing | 0 | 241 server and 1 client passed. 200 prior plus 42 new (23 transition, 17 admin, 2 cancellation). |
| `npm.cmd run build` | 0 | 14 Vite modules, server syntax checks passed |
| `npm.cmd audit` | 0 | Zero reported vulnerabilities |
| `npm.cmd ls --all` | 0 | Dependency tree resolved |
| `npm.cmd run db:verify` | 0 | Atlas replica set 8.0.40-patch-1d3ae863dea, six collections, 24 indexes |
| `npm.cmd run test:db` | 0 | Constraints, commit, rollback and transaction failure verified. Six fixture collections removed. |
| `npm.cmd run test:auth:db` | 0 | Registration, provisioning, login, privacy and rollback passed. Three collections removed. |
| `npm.cmd run test:security:db` | 0 | Role reload, persisted revocation, TTL, log safety and missing index denial passed. Four collections removed. |
| `npm.cmd run test:orders:db` | 0 | Original cancellation race and rollback, five schema checks, five collections removed |
| `npm.cmd run test:partners:db` | 0 | 26 response checks, GPS timing, 200/429 contention, withdrawal 200 and idle 403, restart floor and cleanup of six collections |
| `npm.cmd run test:lifecycle:db` | 0 | Passed twice, 34 live schemas per run and five collections removed each time |
| `npm.cmd run test:db:ttl` | 0 | Eight-day fixture removed, fresh fixture retained and isolated collection removed |
| `node --env-file=server/.env server/scripts/http-smoke.js` | 0 | Health and readiness 200, unknown 404, disconnected readiness 503 and health 200, shutdown passed |
| `git diff --exit-code HEAD -- docs/contracts package-lock.json` | 0 | Four catalogs, checker and root lock unchanged |
| `git check-ignore -- client/.env server/.env` | 0 | Both ignored |
| `git ls-files -- client/.env server/.env` | 0 | Neither tracked |
| `git diff --check` | 0 | Clean |
| `git diff --cached --check` | 0 | Clean |
| `git diff --name-status` | 0 | 26 modified |
| `git diff --cached --name-status` | 0 | Nothing staged |
| `git ls-files --others --exclude-standard` | 0 | Eight new files |
| `git status --short --untracked-files=all` | 0 | 34 files, unstaged |

Additional read-only checks exited 0. Three built client assets contained no matches for configured backend secrets or the synthetic GPS probes. Eight new files passed whitespace and conflict-marker checks. All 151 local link paths resolved across 17 changed documents. These checks cover the tested values and paths.

## Acceptance and limits

- [x] Verified all nine states and 17 T11 policy rows, permission and counter guards, assignment limit and expiry boundaries.
- [x] Preserved transactional PENDING cancellation, history, durable notification, ownership and rollback behavior.
- [x] Verified admin reads, global counts, projections, pagination, denials, query plans and isolated cleanup.
- [x] Preserved 200 prior cases, approved catalogs, dependency pins and database inventory. All requested local integration suites ran.
- [ ] FR-02, FR-04, FR-08 and G2 remain in progress. T04 and T07 still have future resource cases. T11 still needs execution evidence for the other 16 transitions.

No known Day 10 blocker. Hosted CI, Docker, browser and production load tests were not run. Partner active/history reads, nearby search, the order queue, assignment, release, expiry processing, active GPS and sockets remain future work. No persistent accounts, deployment, commit or push.

Suggested commit — `feat(lifecycle): implement delivery state machine and operational order queries`

Next proposal, pending approval — Day 11 nearby-partner search with radius, consent and freshness checks, Haversine distance, 2dsphere plan verification and T10. Day 11 has not started.
