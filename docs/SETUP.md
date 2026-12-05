# Local environment and repository setup

**Baseline:** 0.2.0 | Approved specification | Day 4 database foundation verified


## Day 3 foundation

Use Node 22.20.0 (.nvmrc), npm 11.4.1 and PowerShell 7.4 or later (`pwsh`). If needed, select the pinned Node runtime and run `npm install --global npm@11.4.1` in that Node environment. Verify both versions.

From the root on Windows or Linux:

```sh
npm ci
npm run contracts:check
npm run lint
npm run format:check
npm test
npm run build
npm run dev
```

Vite normally serves http://localhost:5173. Express listens on loopback port 5000 and returns HTTP 404 for unmapped routes. Ctrl+C stops development. One root lockfile covers both packages. See the [command reference](../README.md#foundation-commands).

## Day 4 Atlas setup

Use the maintainer's isolated Atlas development deployment. Supply MONGO_URI in server/.env locally. Keep that file ignored. The Day 4 commands read it with Node's environment-file support and do not require JWT_SECRET. Process environment takes precedence. Use a database-scoped account with privileges to read and write synthetic fixtures, manage indexes and create/drop the run-owned test collections. Keep certificate validation enabled and manage Atlas network access manually.

With a cluster-only URI, the commands select the documented database `live_delivery`. They also accept explicit `live_delivery_dev` or `live_delivery_test_<runid>` names in the URI. Verify the development target before running initialization. From the project root:

```sh
npm run db:indexes
npm run db:verify
npm run test:db
npm run test:db:ttl
```

Initialization is additive. A conflicting index or a new TTL policy on populated history requires review. The integration suite creates randomly named collections in this database and cleans up the collections it created. Default CI uses offline tests.

## Future local replica-set fallback

Prepare Docker Engine or Docker Desktop with Linux containers and Compose v2. Proposed image for review before use is `mongo:8.0.16`. Map loopback port 27017 and mount a named volume at /data/db. Local MongoDB must be replica set, even single-node for tests (MongoDB multi-document transactions). A future local setup can use a Compose file using pinned Mongo image, local-only bind, persistent volume, `--replSet rs0`; initialize with `rs.initiate` using host name resolvable by Node and Mongo container; if host Node connects via localhost, configure advertised host and directConnection appropriately for local only. Verify `rs.status()`, primary, transaction smoke and geospatial indexes before ready. Never silently fall back to standalone. The Day 4 Atlas checks above use run-scoped collections. The local fallback can also use an isolated `live_delivery_test_<runid>` database. Keep test and production data separate.

## Environment contract
Foundation checks use defaults. For later slices copy the package .env.example files to package-local .env files and supply private values locally. Backend PORT=5000, NODE_ENV, MONGO_URI, JWT_SECRET, JWT_ISSUER, JWT_AUDIENCE, CLIENT_ORIGIN, DEMO_MODE (defaults true if absent; false enables registration only in isolated development/test; production must enforce closed registration), optional SEED_ADMIN_EMAIL/PASSWORD only for explicit seed. Client VITE_API_URL (origin only), VITE_SOCKET_URL (origin only), VITE_TILE_URL, VITE_TILE_ATTRIBUTION. Never put secrets in VITE_ variables. Generate secret via `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Validate config with Zod; fail fast on missing/invalid secrets or malformed origins. Canonical local origin http://localhost:5173, API http://localhost:5000/api/v1, socket http://localhost:5000. Device on LAN needs trusted HTTPS for geolocation (localhost exception applies only to device itself).

## Later milestones

Seed, simulation, readiness and browser commands belong to their respective roadmap slices.
