# Deployment, configuration and rollback

**Contract versions** · REST v0.3.0 · State, GPS and socket catalogs v0.2.0


Proposed topology per handbook: Vercel static Vite SPA, Render single always-at-most-one active backend instance, Atlas replica-set cluster; local replica-set fallback required. No paid service assumed; current availability, quotas, sleep, network egress and plan terms must be verified before D29. No deployment performed. Keep static frontend separate from long-lived Socket.IO; do not host the stateful server in short-lived functions.

Preflight: exact lockfile builds, all G5 tests, env validation, secure origins, isolated synthetic demo DB, explicit admin credentials outside repo, index migration before serving, TLS, readiness, no public write permissions. Backend PORT from host, repository-root `npm ci` + `npm start -w server` (production listener planned), bind 0.0.0.0, attach Socket.IO to HTTP server, only one instance; no persistent disk assumption. Frontend build from repository root with `npm ci && npm run build -w client`, output client/dist, SPA rewrite to index.html, VITE_API_URL/VITE_SOCKET_URL backend origin, tile config. CORS + Socket.IO Origin exact frontend URL, no trailing slash; configure proxy trust only for known deployment. Set readiness /ready, liveness /health. Never use wildcard credential CORS. Do not deploy auto-scaling or rolling overlap without redesign of order serialization; choose stop-before-start for demo, tolerate short downtime.

Atlas: dedicated db user minimal access, restrict allowed IPs where feasible, confirm provider egress restrictions, transaction/index support. No 0.0.0.0/0 by default; if provider cannot support safe network restrictions use local demo. Data retention and synthetic seed; backup/restore process documented before non-demo use.

Smoke: open three browser profiles; verify registration is closed and seeded synthetic accounts can log in, online GPS permission over HTTPS, order dispatch, valid socket connection, real-time marker, disconnect/reconnect, terminal cleanup, no wrong-room disclosure; verify direct SPA route, browser console, mobile layout, stale/cold start UX. Record actual endpoints and timestamp, no secrets. Cold-start duration varies; show waking service and backoff, not exact promise. Cloud is optional; local replica-set clean-clone demo is required.

Rollback: stop new deploy, revert to last known commit/image, ensure DB schema backward compatibility before roll back, forward-fix incompatible migrations, never blindly drop indexes or restore DB. Verify /ready, smoke workflow and no pending orphan reservations. Record incident. Local fallback: follow SETUP using replica set; not standalone Mongo. Document provider terms checked and actual deployment status in PROGRESS.

Day 4 exercised the existing isolated Atlas database from the development machine. Development commands and required permissions are in [SETUP](SETUP.md). Application hosting, production migration and readiness remain later milestones.

Day 5 serves the development API on 127.0.0.1. Use root /health for liveness and /ready for workload readiness. Allow the HTTP drain interval of five seconds plus time for DB disconnect before forcing process termination. Review the actual trusted proxy topology and public bind configuration before a future hosted deployment.

The current local Node pin is 22.23.5 with npm 11.4.1. Review the next Node 22.x security release before any later hosted rollout. Day 6 authentication is verified on loopback with private registration closed. Day 7 adds process-local credential budgets and durable session revocation. Hosted deployment remains a later gate. Keep one serving process and follow the [v0.3.0 cutover](SETUP.md). Rolling back to v0.2.0 requires invalidating all outstanding JWTs first because the old server cannot enforce the revocation store.
