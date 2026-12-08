# System architecture and module boundaries

**Contract versions** · REST v0.3.0 · State, GPS and socket catalogs v0.2.0


The client and server are private ESM workspace packages. Day 3 implements the rendering shell and loopback listener. The flows below describe subsequent milestones.

## High-level context
```mermaid
flowchart LR
 C[Customer SPA] -->|HTTPS / Socket.IO| S[Node HTTP server]
 P[Partner SPA / browser GPS] --> S
 A[Admin SPA] --> S
 S --> H[Express REST controllers]
 S --> W[Socket handlers]
 H --> D[Shared domain services]
 W --> D
 D --> M[(MongoDB replica set)]
 C --> T[Map tiles]
 A --> T
 P --> T
```
Client: protected role routes, API wrappers, socket context, tracking hook, map presentation. Server: config, schema/validators, auth/RBAC, order, partner, assignment, state, GPS, notification services; routes/controllers map errors; sockets validate events and invoke services; jobs monitor assignment expiry and readiness. No direct model writes from controller/socket apart from isolated read services. `app.js` testable without listener; `server.js` attaches Socket.IO on same HTTP server and starts jobs after readiness. MongoDB is durable truth, sockets best-effort transport. Map tiles fetched by browser; coordinates not sent to routing vendors.

## Dispatch consistency
```mermaid
sequenceDiagram
 participant A as Admin
 participant S as Assignment service
 participant M as MongoDB
 A->>S: Assign order with expectedVersion
 S->>M: Nearby candidates outside transaction
 S->>M: Transaction: conditional partner claim + order CAS + notifications
 alt Commit
 M-->>S: Committed order
 S-->>A: 200 assignment
 S-->>A: Post-commit event / durable refetch
 else Conflict
 M-->>S: Abort / retry bounded
 S-->>A: 404 no candidate or 409 conflict
 end
```
Candidate query is not reservation. Transaction conditional predicates include pending status/version, fresh online eligible partner with no active order. Inside transaction read then update linked docs; retry transient transaction errors via driver, do not emit within callback. Explicit manual partner must pass same eligibility and radius. Unique active order reservation backstop. No partial writes on abort. State transitions/notifications/partner release same transaction. Unknown commit result: resolve through idempotency/committed state; never send a second assignment blindly.

## GPS & ordering
```mermaid
flowchart TD
 G[watchPosition / simulator] --> V[Check byte limit and identity]
 V --> L[Count attempt then validate fix]
 L --> O[Per-order serialized operation]
 O --> B[Transaction / CAS on active assignment epoch]
 B --> M[(Partner + Order snapshot + optional trail)]
 M --> E[After commit emit to authorized delivery room]
 E --> R[Monotonic reducer and Leaflet marker]
```
Idle GPS writes partner only, not rooms; all idle claims share partner-write contention and eligibility check. Active GPS updates partner and order snapshot within one transaction; order version only lifecycle, trackingSeq per order monotonic; all writes contend on order and verify epoch/status. Server checks auth and active session at action; serialize join, lifecycle mutation and GPS publication per order in single process. Count attempts synchronously and release admission before waiting for the order queue. One queue per order covers every lifecycle writer (including expiry), join and active GPS through commit, publish and eviction. Recheck user, token expiry, state and epoch at execution. Allow 32 waiting per order and 1024 waiting globally. Reject excess or waits beyond 4 seconds with SERVICE_UNAVAILABLE before starting work. Remove expired waiters and empty queues. A wait timeout never cancels an in-flight commit. Join inside order lock: verify state, join room, read snapshot, ack; attach listener before join, discard lower seq/version; if terminal, deny join with INACTIVE_TRACKING and let the client refetch detail. Terminal transition committed, emit safe status, evict, no subsequent GPS emit. If process crashes after commit before emit, reconnect/periodic REST reconciliation recovers. No outbox in MVP; notifications persisted atomically. Single-instance only; distributed locks/outbox/fencing and adapter required before scale-out.

## Auth flow
```mermaid
flowchart LR
 X[Credentials] --> H[Validate + bcrypt]
 H --> J[Signed JWT]
 J --> A[REST / handshake verifies issuer audience exp]
 A --> B[Load active user + role]
 B --> C[Resource ownership + state]
 C --> D[Service]
```
## Deployment and recovery
```mermaid
flowchart LR
 F[Vercel static SPA / local Vite] -->|HTTPS WSS| B[Render single instance / local Node]
 B --> M[(Atlas / local replica set)]
 F --> O[Permitted OSM tiles]
 B --> H[Health + readiness]
```
Dependency direction: UI -> client APIs -> routes -> services -> models. Socket handlers -> same services. Domain state table independent of transport. See DATABASE, API, REALTIME and STATE_MACHINE. No worker, Redis or native mobile requirement for baseline.

## Database lifecycle

Day 4 commands own a single Mongoose connection in server/src/config/db.js. Opening and closing serialize within a process. Reusing the same URI returns the active connection. Connection selection, pool waits and socket inactivity have finite timeouts. Startup checks replica-set and session metadata, disables query buffering and automatic index creation, and maps errors to credential-free messages. CLI entry points release the connection in finally. The Day 5 HTTP process owns this same connection through startup, request serving and shutdown.

## Day 5 HTTP lifecycle

Importing app.js constructs middleware without a listener or DB access. startServer validates configuration, installs process signal handlers, connects to the replica set, verifies existing index metadata and commits a read-only snapshot transaction. Only then does it bind the loopback listener. Startup failure closes acquired resources and the CLI exits 1. Runtime readiness shares one bounded primary ping. Shutdown disables readiness, closes the listener, drains for up to five seconds, closes remaining HTTP connections and disconnects Mongoose. The same shutdown promise handles repeated calls. Day 15 can attach Socket.IO to the owned HTTP server and extend its drain sequence.

Day 6 mounts an Express router under /api/v1 during validated server startup. The service applies registration policy, strict input parsing and public serialization. The account store uses the existing connection and models. The registration and provisioning paths share password hashing and account creation. Partner creation writes the user and profile in a single transaction. Tokens are issued after persistence succeeds. Protected identity reads verify the token before fetching the current account.

## Day 7 request boundary

Request ID and completion logging → Helmet → auth no-store → exact-origin CORS → global IP guard → credential peer guard → media/size/JSON validation → route. Accepted preflights finish in CORS. Credential routes charge the account and reserve a work slot before entering the existing registration or login service. Protected handlers authenticate before general roles, then validate route-specific input and scope the resource. /auth/me serializes the verified identity. Logout verifies the signed session and active account before the idempotent revocation write. The centralized error handler and completion logger finish failures. Express 5 request parts stay intact and parsed data goes into res.locals.input. Mutation services must re-read ownership and state inside the transaction. [Policy matrix](DAY_07_REVIEW.md)

## Customer order services

The production server composes the authentication and order routers under the same /api/v1 middleware stack. The orders module owns strict input parsing, request fingerprinting, conditional writes and response projections. Protected mutations reload the bearer session and current role at the service boundary. Cancellation repeats this check on each transaction attempt. A single conditional update changes the order, and its customer notification commits in the same transaction. Before introducing assignment and realtime writers, route lifecycle changes through the planned per-order queue, reauthorize when work starts and retain the database version and reservation predicates. After a successful commit the future publisher can emit and evict under the queue. [Implementation and tests](DAY_08_REVIEW.md)

## Day 9 implemented path

The server constructs one GPS attempt limiter and injects it into the partner router. Express bounds JSON, authenticates the current account and enforces the partner role. The router charges attempts before strict schema validation. The partner service checks ownership, refreshes identity and applies the transport-independent sample policy before a conditional MongoDB write. Identity and availability share a Partner serializer. GPS speed checks and order distances share the Haversine calculation.

Future active REST and socket handlers must use the same limiter instance, persisted partner floor and validation rules. Active tracking will need its own order authorization and transaction. Day 11 can combine the existing 2dsphere index with dispatchEligible. Day 12 must recheck within the transaction because a candidate can withdraw or become reserved after discovery. [Write guards](DATABASE.md#day-9-partner-writes)

## Day 10 lifecycle boundary

orders/rules.js reads the approved transition catalog and shares assignment counting with the model. orders/stateMachine.js evaluates verified context without I/O. orders/service.js owns the transaction, conditional write and durable notification. admin/routes.js and admin/service.js use the existing authentication and projections. A policy success grants no lock.

The planned Day 12 queue will admit up to 32 waiting per order and 1,024 globally with a 4,000 ms wait limit, matching [gps-policy.json](contracts/gps-policy.json). At execution reload identity, epoch, version and reservation state. Re-evaluate on retries and retain conditional database predicates. Keep transaction reads and writes serial and publish only after commit. The queue and participating future writers are deferred.
