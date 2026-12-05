# Day 5 Express infrastructure · 2026-12-06

**Verified locally against Atlas.** The application started on loopback, served both root probes, detected the loss of its own database connection and closed its listener. G1 remains in progress.

## Implementation inventory

| Files under server/ | Responsibility |
|---|---|
| package.json, src/app.js, src/server.js | Load the server workspace environment, compose middleware, own the listener and signals |
| src/config/env.js, db.js, readiness.js | Validate settings, reuse the Day 4 URI parser and connection, verify startup prerequisites and bound readiness checks |
| src/middleware/errors.js, logging.js | Sanitize errors, assign request IDs, record completion and aborts |
| tests/config.test.js, fixtures/config.js, http.test.js, lifecycle.test.js | Synthetic configurations, middleware and lifecycle scenarios |
| scripts/http-smoke.js | Read-only live HTTP verification with controlled disconnect and teardown |

Updated README, CHANGELOG and docs/{SETUP,ARCHITECTURE,API,SECURITY,DEPENDENCIES,TESTING,OPERATIONS,DEBUGGING,DEPLOYMENT,IMPLEMENTATION,TRACEABILITY,PROGRESS}, plus this review. Model definitions, indexes and the root lockfile match the Day 4 checkpoint.

## Startup, request handling and shutdown

Node loads server/.env from the server workspace. Process values take precedence. Zod checks NODE_ENV, decimal PORT (1–65535), MONGO_URI, JWT_SECRET, nonempty JWT_ISSUER/JWT_AUDIENCE, canonical HTTP(S) CLIENT_ORIGIN and literal true/false DEMO_MODE. Demo mode defaults to true and production requires true. Secret checks enforce minimum length and reject common placeholders. The maintainer supplies at least 32 random bytes; validation cannot establish randomness. Both local files had the required template keys. The issuer, audience and client API origin matched the examples.

Startup validates configuration before external side effects, connects to the replica set, verifies index metadata and commits a read-only snapshot transaction before opening the HTTP port. A failed prerequisite or port conflict triggers cleanup and a nonzero CLI exit. The listener binds 127.0.0.1.

Middleware runs in order:

1. Generate a UUID, set X-Request-Id and register completion logging.
2. Apply Helmet and exact-origin CORS. Approved browser preflights finish here. Allowed methods are GET, POST, PATCH and OPTIONS. Permitted headers include Authorization, Content-Type and Idempotency-Key. A foreign Origin receives 403. Originless requests continue.
3. Apply the single-process 120 requests/minute per-IP guard using the socket peer. Trust proxy defaults to false.
4. Validate nonempty body media type, then parse application/json up to 20 KiB.
5. Dispatch root probes, followed by the optional API router and the 404 fallback.
6. Map errors to stable codes. The finish/close listeners emit one record with generated ID, method, registered path template or unmatched, status, duration, outcome and safe error code when applicable. User-provided paths, IDs, query parameters, headers, bodies and raw exception messages are excluded.

Both successful probe handlers send HTTP 200 with `{"ok":true,"data":{"status":"ok"}}` and Cache-Control: no-store. Liveness touches no database resources. Readiness checks connection state and a shared primary ping with a one-second deadline. It caches the result for 500 ms. Disconnection or shutdown overrides cached success immediately. A timed-out driver operation retains its slot until settlement. Index and transaction checks run on startup; later index drift requires explicit verification.

| Error category | HTTP status and code |
|---|---|
| Invalid JSON, unsupported body type/encoding, Zod or Mongoose validation, invalid ObjectId | 400 VALIDATION_ERROR |
| Foreign origin | 403 FORBIDDEN |
| Unknown route | 404 NOT_FOUND |
| Duplicate email key | 409 DUPLICATE_EMAIL |
| Oversized JSON | 413 PAYLOAD_TOO_LARGE |
| IP limit | 429 RATE_LIMITED |
| Database availability fault or failed readiness | 503 SERVICE_UNAVAILABLE |
| Unexpected synchronous/asynchronous error, unclassified unique index failure | 500 INTERNAL_ERROR |

The error envelope contains ok=false and error.{code,message,requestId}. Unsupported media uses the existing validation code because the baseline has no dedicated 415 application code. Other unique keys require domain context before they can receive a specific conflict code. A fault after headers are sent closes the response.

SIGINT/SIGTERM disable readiness and stop acceptance. Existing connections get up to five seconds to drain before force-close. The server then disconnects Mongoose and removes its signal handlers. Repeated shutdown calls share one cleanup. Signals during initialization prevent serving partial startup state. Day 15 can attach Socket.IO to this HTTP server and participate in the same shutdown sequence.

## Verification record

Starting checkpoint 1fbb13c on a clean main. Commands ran from the repository root under PowerShell. Final invocations exited 0 except the intentional negative CLI check.

| Command | Observed result |
|---|---|
| `node -v`, `npm.cmd -v`, `git log -1 --oneline`, `git status --short --branch` | Node v22.20.0, npm 11.4.1 and the committed Day 4 checkpoint |
| `npm.cmd ci` | 395 packages installed, 404 audited |
| `npm.cmd run contracts:check` | OpenAPI passed, 13/13 examples and catalog checks passed. Inventory of 26 REST operations, seven events, nine states and 17 transition rules |
| `npm.cmd run format`, `npm.cmd run format:check`, `npm.cmd run lint` | Formatting and both ESLint runs passed |
| `npm.cmd test` | 66/66 offline tests across six files. Client 1, server 65. Includes all 22 existing cases and 44 new cases |
| `npm.cmd run build` | Vite built 14 modules and emitted the client assets. Server entry syntax checks passed |
| `npm.cmd audit`, `npm.cmd ls --all` | Zero known package vulnerabilities and successful dependency resolution |
| `npm.cmd run db:verify` | Verified the isolated live_delivery replica set and all 22 indexes on five collections |
| `node --env-file=server/.env server/scripts/http-smoke.js` | Listener on port 5000. Health 200, ready 200, unknown route 404. After closing only this process's DB connection, ready 503 and health 200. Verified HTTP shutdown |
| `npm.cmd start -w server` with temporary process override JWT_SECRET=invalid | **Expected exit 1.** Startup named the failing key without revealing its value |
| `git check-ignore server/.env client/.env`, `git ls-files -- server/.env client/.env` | Both ignored, neither tracked |
| `git diff --exit-code HEAD -- docs/contracts package-lock.json` | Four approved JSON contracts, PowerShell checker and root lockfile match HEAD |
| `git diff --check`, `git diff --cached --check` | Working-tree and staged whitespace checks. New files checked separately |

Recovered failures included one lint finding in startup error wrapping, one formatter finding in the error handler and a test assertion that ran before Node delivered a socket close event. The test now waits for that event. The final gates passed.

**Acceptance and limits.** Configuration, HTTP security, request limits, redaction, error mapping, probe bodies, ping failure and timeout, startup failure, port conflict, bounded shutdown and read-only Atlas verification passed. Hosted CI, Docker and the Day 4 write/TTL integration suites were unrun this session. FR-18, NFR-04 and NFR-07 have partial evidence. The Node 22.20.0 pin predates later security patches. Any runtime upgrade requires separate approval and regression verification. [Node.js November 2026 security release](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases/)

Next separately authorized slice is Day 6 identity, password hashing, token handling and private-demo accounts. Suggested commit message is `feat(server): add validated configuration security middleware and operational endpoints`.

## Interview notes

| Concept | What it does here and what can go wrong | Verification |
|---|---|---|
| Express app and HTTP server | The app turns requests into responses. The Node server owns the network port and connections. Separating them lets tests exercise routes without booting Atlas. | Supertest exercised the app. A separate occupied-port test checked startup cleanup. |
| Middleware order and request lifecycle | A request gets its ID before any policy can reject it. Parsing precedes routes and the error mapper comes last. Putting logging after the parser would lose malformed requests. | Sent malformed, oversized and unmapped requests and checked status, body and IDs. |
| Zod and fail-fast startup | Validation converts strings, checks origins and enforces closed registration in production. Otherwise the string "false" could enable a flag, or startup could accept an unusable secret. | Synthetic configuration cases plus a real CLI run with a deliberately invalid secret. |
| CORS | A browser needs permission to read a response across origins. The configured frontend gets permission. A command-line client can omit Origin, so business requests still need authentication. | Allowed and rejected origin tests, preflight checks and an originless request. |
| Helmet | HTTP response headers tell browsers how to handle content. For example, nosniff prevents guessing another content type. | Checked nosniff, CSP and the absence of X-Powered-By. |
| Request IDs and structured logs | An ID connects the caller's error to one log entry. Recording a registered route template avoids collecting sensitive path or query values. | Sent synthetic private values in URL, headers and body. Checked exact log fields and one entry after abort. |
| Centralized errors and Express 5 promises | Express forwards thrown errors and rejected handler promises to one mapper. That keeps private exception text out of JSON and prevents failures returning a success status. | Tested synchronous and asynchronous failures, validation, duplicate keys, DB failure and a partial response. |
| Liveness and readiness | A process can still answer HTTP while its database is down. A traffic router can stop sending workload while continuing to check the process. | Live smoke observed readiness 503 and liveness 200 after closing its own DB connection. |
| Graceful shutdown | The server disables readiness and stops accepting connections before closing the database. A deadline prevents one unfinished request from blocking exit. | Tested simulated signals, an unfinished request, repeated shutdown and listener release. |
| Dependency injection | Supplying a test logger and readiness/DB functions allows deliberate failures without touching the real Atlas cluster. | Simulated a failed connection, failed index/transaction initialization, late ping and interrupted startup. |
| Client and server secrets | Browser bundles and VITE_ values are readable by clients. Keeping the URI and signing secret server-side prevents browser exposure. | Checked template keys, Git ignore/tracking state and redaction of synthetic sensitive values in responses and logs. |
