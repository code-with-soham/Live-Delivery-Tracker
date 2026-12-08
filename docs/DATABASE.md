# Data model, indexes and transactional invariants

**Contract versions** · REST v0.3.0 · State, GPS and socket catalogs v0.2.0


Domain entity IDs use ObjectId in MongoDB and strings on the wire. Revoked sessions use their UUIDv4 jti as a string primary key. Dates BSON UTC; wire ISO 8601. GeoJSON Point `coordinates:[longitude,latitude]`; exactly two finite numbers, longitude [-180,180], latitude [-90,90]. Reusable strict schema for all points; no fabricated [0,0] defaults. `null`/absent location until consent and valid fix; exclude absent from geo search. Mongoose schema validation plus strict Zod input. API named latitude/longitude; Leaflet [latitude,longitude].

```mermaid
erDiagram
 USERS ||--o| DELIVERY_PARTNERS : profile
 USERS ||--o{ ORDERS : owns
 DELIVERY_PARTNERS o|--o{ ORDERS : assigned
 ORDERS ||--o{ LOCATION_HISTORY : trail
 USERS ||--o{ NOTIFICATIONS : receives
 ORDERS ||--o{ NOTIFICATIONS : triggers
```
| Collection | Fields (required unless marked ?) | Constraints/indexes |
|---|---|---|
| users | name, email normalized, passwordHash, role, isActive, createdAt, updatedAt | unique email, role; passwordHash select:false; role customer/partner/admin |
| deliveryPartners | userId, vehicleType, isOnline=false, isAvailable=false, activeOrderId?, location?, lastSampleAt?, lastLocationAt?, lastAccuracyMeters?, consentAt?, lastGpsAcceptedAt? | unique userId; location 2dsphere; isOnline/isAvailable/lastLocationAt; unique partial activeOrderId where ObjectId |
| orders | customerId, partnerId?, pickupAddress, dropoffAddress, pickupLocation, dropoffLocation, packageNotes?, status, statusHistory[], version=0, assignmentEpoch=0, trackingSeq=0, latestLocation?, offerExpiresAt?, isActiveAssignment=false, createKey, createRequestHash, rejectedPartnerIds[], createdAt, updatedAt | unique (customerId,createKey); unique partial partnerId where isActiveAssignment=true; customerId/createdAt; partnerId/status; status/createdAt; status/offerExpiresAt |
| locationHistory | orderId, partnerId, assignmentEpoch, trackingSeq, location, accuracyMeters, sampleAt, recordedAt | unique (orderId,trackingSeq); orderId/recordedAt; single-field TTL recordedAt 604800s |
| revokedSessions | _id (UUIDv4 string), expiresAt (UTC expiry for cleanup) | unique default _id index and single-field TTL expiresAt with expireAfterSeconds 0 |
| notifications | userId, orderId, version, type, message, isRead=false, createdAt, updatedAt | unique (userId,orderId,version,type); userId/isRead/createdAt |

Order `statusHistory` entry: status, from?, operation, assignmentEpoch, changedBy (userId or null for system), timestamp, note?; append on lifecycle mutation only; cap transition retries through max 20 assignments per order (count committed PENDING-to-ASSIGNED entries in the same transaction; otherwise explicit cancel/new order), not silent truncation. `latestLocation`: latitude/longitude converted to GeoJSON internally, accuracy, sampleAt, receivedAt, assignmentEpoch, trackingSeq. Snapshot only current assignment; remove on release/terminal; trail separate. Customer can read historic order-specific trail for 7 days from recordedAt (including prior accepted segments) but not current partner profile; filter by age at read regardless of delayed TTL. Order retains past partnerId on terminal for history; unassign clears it, partner history uses statusHistory assignment metadata (record affected partnerId and the association’s epoch on assign and release, even when the order epoch advances). Pair entries by assignment epoch for former-partner history. Derive release outcome from operation and terminal state. No raw GPS in history entries or notifications.

## Invariants
1. `activeOrderId != null` implies unavailable, reserved order same partner and `isActiveAssignment=true`. `isAvailable=true` only if online, no reservation, consent, fresh valid location at query time. Availability flag is intent/eligibility hint; freshness checked always.
2. Reserved states ASSIGNED/ACCEPTED/PICKED_UP/IN_TRANSIT/ARRIVING; terminal and PENDING not reserved. Terminal releases reservation, clears order snapshot, clears partner location; retain consent if online, clear location/lastSampleAt/lastLocationAt/lastAccuracyMeters, set available=false until next fresh idle fix. Offline clears location and consent. No stale prior-job position used for new assignment.
3. All lifecycle mutations CAS on version and expected state; increment version once. Every assignment/unassign increments epoch; GPS increments trackingSeq only (never reset sequence); terminal invalidates active epoch. One live reservation per order and partner; notifications inserted in same transaction.
4. `lastLocationAt` is server receipt, `lastSampleAt` client sample. GPS limit uses server `lastGpsAcceptedAt` persisted across reconnect and transport, even release. Validate timestamps separately. History stored on first point for epoch, then both movement and time thresholds; history sampling inside serialized GPS transaction, query latest trail for epoch; do not store every ping. Apply 7-day cutoff, TTL cleanup asynchronous.

## Geospatial query
Use `$near` on indexed location with GeoJSON $geometry, $maxDistance in metres; filters online, available, activeOrderId null, consent, `lastLocationAt >= now-120000`, accuracy <=250. Limit 5 default for dispatch candidates (max 50 nearby list). Derive pickup coordinates from stored order for assignment. Recheck all predicates and distance after claim candidate read inside transaction. Compute displayed Haversine distance; not road distance. Avoid promising complexity without explain/benchmark. Verify index and execution with representative fixtures.

## Lifecycle operations
Register partner + profile transactionally. Assignment, rejection, admin unassignment, terminal and notifications use transaction. GPS active update order+partner+trail in transaction with CAS epoch, status and monotonic sample. Use driver retry semantics, never parallel operations in a transaction; post-commit publish only. Local and test DB must be replica set. Verify named indexes with explicit non-destructive migration and readiness; never blindly sync/drop indexes in production. Seed synthetic customers/partners/admin using environment only; test TTL config/read cutoff without waiting seven days. Backups/restore rehearsed before real deployment.

## Day 4 implementation

The five Day 4 collection names and BSON fields correspond to the schemas under server/src/models. `modelsFor(connection)` binds the schemas to their explicit collection names. All five schemas reject unknown fields. Users, orders and notifications have Mongoose-managed timestamps. The default user projection excludes passwordHash. The baseline specifies activation via isActive and contains no separate token revision counter.

Order assignment history resides in statusHistory. The assignmentCount virtual derives the number of committed PENDING-to-ASSIGNED entries from that array. Document validation rejects a twenty-first entry. Future lifecycle services must also check the count and update version, epoch, custody state, reservation and notifications inside the transaction. Release history records the affected profile and association epoch. Offer expiration uses offerExpiresAt. For latestLocation the embedded point is `location`, accompanied by accuracy, sampleAt, receivedAt, assignmentEpoch and trackingSeq.

Point coordinates preserve numeric input types for validation. API input conversion must map named longitude and latitude to storage order. Range checks cannot detect a swap when both numbers fall within latitude bounds. LocationHistory.recordedAt is an immutable date defaulted by the server. Future replay queries must apply the seven-day cutoff even before TTL cleanup runs.

Actual index keys, partial filters, uniqueness and retention observations are in the [verification record](DAY_04_REVIEW.md).

Day 6 uses the established normalized unique email index and unique partner userId index. Login explicitly selects passwordHash; ordinary identity/profile queries use the default projection. Creation of a partner profile and its user commits atomically. The API constructs allowlisted identity DTOs. The run-owned integration fixture verified rollback after a profile write rejection and the native email constraint during concurrent registration.

The v0.3.0 additive migration creates revokedSessions on the approved development replica set. A revocation row has just the session key and a deletion date five minutes after JWT expiry to tolerate small clock differences. Keep application and database clocks synchronized. A primary check denies revoked sessions immediately, independent of the TTL sweep. Initialize before serving v0.3.0 and verify all 24 indexes. The initializer refuses to introduce unverified TTL settings on populated session storage. Restore from lost revocation data requires invalidating outstanding credentials before serving again. [Cutover procedure](SETUP.md)

## Order persistence in Day 8

Creation writes both order and initial history in one MongoDB document. The unique customerId/createKey index selects the winner in a race. A losing insert reads the scoped winner from the primary with majority read concern and compares its createRequestHash. Cancellation uses a replica-set transaction and a conditional order update including version, epoch, state, reservation fields and customer ownership where applicable. It inserts one DELIVERY_CANCELLED record for the customer at the new version. A notification constraint failure rolls back the order. No schema or index migration is needed. [Atlas evidence](DAY_08_REVIEW.md)

## Day 9 partner writes

The existing DeliveryPartner stores one latest GeoJSON Point in longitude, latitude order. A new profile has no location or consent. A successful fix sets lastAccuracyMeters, lastSampleAt from the device, lastGpsAcceptedAt and lastLocationAt from the same server instant, and isAvailable. Online also sets isOnline and establishes consentAt or preserves continuing consent.

The service reads the primary, checks identity again and uses one majority-acknowledged findOneAndUpdate with validators. Match _id, userId, null activeOrderId and the observed isOnline, isAvailable, consentAt, lastSampleAt, lastGpsAcceptedAt, lastLocationAt and updatedAt. A miss permits one diagnostic read and no automatic write retry. Offline matches the owner and absence of a reservation regardless of an intervening idle fix. It clears the point, accuracy, sample time, receipt and consent, sets both flags false and retains lastGpsAcceptedAt.

Only the partner document changes. No order snapshot, sequence, history or notification is written. Six collections and 24 indexes remain. Future assignment must recheck eligibility and conditionally reserve this same document inside its order transaction.

## Day 10 lifecycle and operational reads

Order validation and policy share the committed PENDING → ASSIGNED counter. No stored counter was added. An assignment history entry uses the new association epoch. Release and terminal entries keep the affected association epoch even as the order invalidates it. Each entry has from, status, operation, assignmentEpoch, changedBy (null for system), timestamp and applicable partnerId and note. Creation history is retained. Only the cancellation transaction appends a transition today.

The admin order aggregation groups all statuses for global counts, then uses the selected count for filtered total. On 13 synthetic orders, the PENDING page used status_1_createdAt_-1 and examined two documents. The unfiltered page examined all 13 via collection scan. Both plans sorted for the deterministic order. The count and page reads are separate. No new index was added. [Live checks](DAY_10_REVIEW.md#atlas-evidence)
