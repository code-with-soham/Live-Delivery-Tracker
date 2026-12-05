# Day 4 database foundation · 2026-12-05

**Verified on the isolated Atlas development replica set.** Node 22.20.0, npm 11.4.1, Mongoose 9.13.2 and MongoDB driver 7.9.1. The existing URI omitted a database name, so the commands selected the documented `live_delivery` database. The initial catalog was empty. The handshake confirmed replica-set membership and logical sessions. MongoDB reported `8.0.39-patch-a3d00565977`. Hostnames, credentials and replica-set identifiers are omitted.

## Models and observed indexes

Each collection also had MongoDB's unique `_id_` index. The following 17 additional indexes were read back from the development database. Compound keys appear in stored order. Plain field names indicate ascending keys and ↓ indicates descending order.

| Collection and model | Stored data | Additional index keys and options |
|---|---|---|
| users · User | Normalized email, name, passwordHash (excluded by default), role, activation and timestamps | **unique** email · role |
| deliveryPartners · DeliveryPartner | User reference, vehicle, online and availability flags, reservation, optional point, consent, sample/receipt times, accuracy and persisted GPS rate floor | **unique** userId · location **2dsphere** · (isOnline, isAvailable, lastLocationAt↓) · **unique** activeOrderId where its BSON type is ObjectId |
| orders · Order | Customer and partner refs, addresses/points, notes, lifecycle status, statusHistory, version, assignmentEpoch, trackingSeq, snapshot, expiry, reservation flag, create key/hash, rejected partners and timestamps | **unique** (customerId, createKey) · **unique** partnerId where isActiveAssignment=true · (customerId, createdAt↓) · (partnerId, status) · (status, createdAt↓) · (status, offerExpiresAt) |
| locationHistory · LocationHistory | Order, partner, association epoch, sequence, point, accuracy, device sample time and server recording time | **unique** (orderId, trackingSeq) · (orderId, recordedAt) · recordedAt **TTL 604800 seconds** |
| notifications · Notification | Recipient user, order, version, approved event type, message, read flag and timestamps | **unique** (userId, orderId, version, type) · (userId, isRead, createdAt↓) |

Order statusHistory stores the actor, operation, old/new state, association epoch, affected partner, timestamp and note. The committed PENDING-to-ASSIGNED count is derived from those entries. Document validation accepts 20 and rejects 21. Future dispatch must recheck inside the assignment transaction. Custody is represented by lifecycle states and transition history. Account activation and the baseline token policy apply to identity. See [DATABASE](DATABASE.md) for exact field names and service invariants.

## Transactions and isolation

Each scenario used a new session and serial writes to synthetic users and partner profiles. After each transaction, queries outside the session counted only its two IDs.

| Scenario | Users found | Profiles found | Outcome |
|---|---:|---:|---|
| Majority commit | 1 | 1 | Both writes readable after commit |
| Controlled error after both writes | 0 | 0 | Explicit abort rolled back both |
| Duplicate normalized email after both writes | 0 | 0 | Server returned duplicate key 11000 and neither associated record persisted |

The live suite also verified default password projection, user/profile uniqueness, a bounded nearby query, idempotency and both partial reservation constraints, trail sequence uniqueness and notification deduplication. TTL metadata matched the schema. In a separate test an eight-day-old point disappeared within the 120-second observation window while a fresh control remained. The final catalog contained five empty application collections and zero Day 4 fixture collections.

## Command record

Executed from the project root with PowerShell. Exit 0 for each final invocation below.

| Command | Observed result |
|---|---|
| `node --version`, `npm.cmd --version` | v22.20.0 and 11.4.1 |
| `npm.cmd ci` | 395 packages installed, 404 audited |
| `npm.cmd run contracts:check` | OpenAPI validated, all 13 examples and catalog/reference checks passed |
| `npm.cmd run format`, `npm.cmd run format:check`, `npm.cmd run lint` | Changed source formatted, all matched files passed Prettier and both ESLint workspace runs passed |
| `npm.cmd test` | 22/22 passed. Client 1 and server 21 across three test files. Zero failed or skipped |
| `npm.cmd run build` | Vite built 14 modules and emitted HTML/CSS/JS. Both server entry files passed syntax checks |
| `npm.cmd audit`, `npm.cmd ls --all` | Zero known dependency vulnerabilities. Dependency tree resolved successfully |
| `npm.cmd run db:indexes` | Created and verified 22 indexes across five collections. A repeat run on the populated index catalog passed |
| `npm.cmd run db:verify` | Read-only metadata verification passed against the replica set |
| `npm.cmd run test:db` | All 10 live checks passed, including cleanup of five owned collections |
| `npm.cmd run test:db:ttl` | Observed expiration and fresh-record retention. Verified cleanup of the separate collection |
| `git diff --exit-code HEAD -- docs/contracts package-lock.json` | No diff. All four approved v0.2.0 JSON files, checker and root lockfile match HEAD |
| `git check-ignore server/.env client/.env`, `git ls-files -- server/.env client/.env` | Both ignored, neither tracked. Example templates contain placeholders/local values. A value-presence check found neither supplied backend credential in the client environment |
| `git diff --check` | Passed |

**Recovered failure.** The first `npm.cmd run test:db` exited 1 after its database assertions passed. Atlas rejected the final listCollections filter with code 8000. Independent catalog readback found zero collections with that run's prefix. The revised check filters returned names locally and passed on rerun. An early initialization also emitted a driver warning that timeoutMS was ineffective. The final configuration uses server selection, connect, pool wait and socket timeouts.

## Files and handoff

Added server/src/config/{db,indexes}.js, server/src/models/{User,DeliveryPartner,Order,LocationHistory,Notification,fields,index}.js, server/scripts/database.js, and server/tests/{models.test,database.integration,retention.integration}.js. Updated root and server package scripts. Retained the existing dependencies.

Updated README, CHANGELOG and docs/{DATABASE,ARCHITECTURE,SETUP,DEPENDENCIES,TESTING,IMPLEMENTATION,DECISIONS,DEPLOYMENT,TRACEABILITY,PROGRESS}. Added this review and [ADR 0002](adr/0002-database-foundation.md). The untracked client and server .gitignore files predated this task.

The Day 4 checklist passed for connection lifecycle, five schemas, bounded points and assignment count, index initialization and readback, native constraints, nearby lookup, three transaction scenarios, TTL, cleanup, dependency audit, credential handling, contract preservation and offline gates. Hosted CI and the Docker fallback were unrun. Evidence covers the database prerequisites of T02, T10, T12–T14, T24 and T31. Full feature tests, release acceptance and G1 remain open.

The next bounded slice, upon approval, is Day 5 Express configuration, sanitized errors, health and readiness. Suggested commit: `feat(db): implement MongoDB models indexes and transaction verification`.

## Interview notes

- A **database** groups collections. Here `live_delivery` contains `orders`, and one order **document** holds a customer's pickup, drop-off and status history. A Mongoose **schema** describes those fields and validators. A **model** binds that schema to a collection on a connection and supplies query/write methods.
- **ObjectId references** link records. An order's customerId points to a user's _id. MongoDB stores the identifier. Future services check that the referenced user exists, has the right role and owns the requested resource.
- A **replica set** maintains copies of the data and elects a primary. A handshake identifies the topology. Only a write-and-readback exercise demonstrates that this client, deployment and credentials can commit or abort a transaction.
- **ACID** means atomicity, consistency, isolation and durability. In the smoke test the user and profile committed together, the unique email constraint held, outside reads saw the final outcome, and the acknowledged commit was readable afterward. Replication and write concern determine the durability guarantee. A process-crash or failover drill would test additional failure modes.
- A **unique index** rejects a duplicate normalized email even during concurrent inserts. A **compound index** orders entries by several keys. The unique customerId/createKey pair lets different customers reuse the same request key while preventing duplicates for one customer.
- **GeoJSON** stores a Point as [longitude, latitude]. Leaflet consumes [latitude, longitude]. The **2dsphere index** lets MongoDB find nearby partners by distance on the globe. Two swapped numbers can each be in range, so convert by field name at the boundary.
- A **TTL index** makes old trail records eligible for background deletion seven days after server recording time. Replay must apply the cutoff when reading because deletion can lag.
- **Schema validation** can reject a malformed point or a twenty-first assignment in a document. Only the later transactional service can recheck partner eligibility, reserve that partner, update the order and insert a notification atomically. The Day 4 constraint rollback is evidence for that mechanism. Day 12 owns the dispatch race test.
