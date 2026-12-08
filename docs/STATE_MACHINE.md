# Delivery state machine and actor permissions

**Baseline:** 0.2.0 | Approved specification | Day 10 policy verified, one production transition


Authoritative transition table also in contracts/state-machine.json. States: PENDING, ASSIGNED, ACCEPTED, PICKED_UP, IN_TRANSIT, ARRIVING, DELIVERED, CANCELLED, FAILED. Reserved: ASSIGNED through ARRIVING; live: ACCEPTED through ARRIVING. Terminal: DELIVERED/CANCELLED/FAILED. Every lifecycle request includes expectedVersion; mismatch returns 409. Actors below must own resource or be admin. No arbitrary PATCH status by customer/admin.

| From | To | Actor / operation | Effects |
|---|---|---|---|
| PENDING | ASSIGNED | admin assign | Transactional claim; epoch++; expiry now+120s; clear snapshot; notify |
| PENDING | CANCELLED | customer owner/admin cancel | Terminal, no reserved partner |
| ASSIGNED | ACCEPTED | assigned partner status | Check offer not expired; clear expiry; enable active GPS |
| ASSIGNED | PENDING | assigned partner reject, admin unassign, system expire | Release, epoch++, clear snapshot, mark rejected partner only for reject/expire; notify |
| ASSIGNED | CANCELLED | owner/admin cancel | Release, terminal cleanup |
| ACCEPTED | PICKED_UP | assigned partner status | Confirm parcel custody |
| ACCEPTED | CANCELLED | admin cancel | Reason required; release, terminal |
| ACCEPTED | PENDING | admin unassign | Reason required; pre-pickup only, release and close tracking |
| PICKED_UP | IN_TRANSIT | assigned partner status | Begin trip |
| PICKED_UP | FAILED | assigned partner/admin fail | Reason required; terminal, manual custody resolution |
| IN_TRANSIT | ARRIVING | assigned partner status | Manual, distance informational |
| IN_TRANSIT | DELIVERED | assigned partner status | Allow direct delivery per handbook; confirm |
| IN_TRANSIT | FAILED | assigned partner/admin fail | Reason required |
| ARRIVING | DELIVERED | assigned partner status | Terminal |
| ARRIVING | FAILED | assigned partner/admin fail | Reason required |

```mermaid
stateDiagram-v2
 [*] --> PENDING
 PENDING --> ASSIGNED
 PENDING --> CANCELLED
 ASSIGNED --> ACCEPTED
 ASSIGNED --> PENDING
 ASSIGNED --> CANCELLED
 ACCEPTED --> PICKED_UP
 ACCEPTED --> PENDING
 ACCEPTED --> CANCELLED
 PICKED_UP --> IN_TRANSIT
 PICKED_UP --> FAILED
 IN_TRANSIT --> ARRIVING
 IN_TRANSIT --> DELIVERED
 IN_TRANSIT --> FAILED
 ARRIVING --> DELIVERED
 ARRIVING --> FAILED
```

Before claiming a partner, check expectedVersion and PENDING, then count committed assignments in statusHistory within the transaction. At 20, return 409 ASSIGNMENT_LIMIT_REACHED without writes or notifications. Cancellation and creation of a new order remain available.

On each commit append statusHistory with actor, from, to, partner association, server timestamp, note; increment version; persist notifications to customer and affected partner (admin recipient optional not assumed). Release sets activeOrderId null, available false, clears position until fresh idle fix; online consent remains if online. On unassignment/terminal: clear order latestLocation, invalidate epoch, stop order-specific GPS and evict room after status event. If partner stays online, idle sharing is explicitly indicated; user may go offline. ASSIGNED rejection is an explicit endpoint, not generic status. Admin reassignment is unassign then new assign (two intentional transactions; order can remain pending if no candidate). Timeout job checks expired ASSIGNED offers every 10s with version CAS; accept after expiry rejected even before job. No automatic reassignment or post-pickup cancel; admin FAILED enables operational recovery, no fabricated proof of delivery. Duplicate/stale transition fails 409; client refetches rather than replaying blindly.

## Implemented Day 8 transition

PENDING → CANCELLED is available to the owner and admin. The transaction rejects any existing reservation, checks expectedVersion, increments version and assignmentEpoch once, clears a stale snapshot, appends history with the actor, reason and server time, and persists one customer notification. trackingSeq is preserved. If the transaction aborts neither change commits. Day 10 routes this mutation through the shared evaluator. ASSIGNED cancellation and admin cancellation from ACCEPTED require the Day 12–13 partner release transaction. [Concurrency and rollback evidence](DAY_08_REVIEW.md)

## Runtime policy

[The 17-row matrix and T11 coverage](DAY_10_REVIEW.md#transition-matrix) follow catalog order. The evaluator receives a verified principal, operation, target for status changes, persisted order, expectedVersion, server time and relevant association context. Only the internal worker capability can request expiry. Reserved operations compare the server-captured association epoch and both reservation directions. Future partner status FAILED maps to the catalog operation fail. Acceptance requires server time strictly before expiry. Expiry starts at the deadline.

The result describes reservation, offer, snapshot, exclusion, custody and notification effects and a proposed history entry. The evaluator never writes or increments the order. Only PENDING cancellation can pass the execution gate. A valid but deferred reserved cancellation returns the existing 503. Missing ownership is hidden before version checks. A stale expectedVersion precedes the assignment count check. Both unassign edges, all failures and ACCEPTED cancellation require a reason. Committed assignment 20 is allowed. A further offer is blocked.
