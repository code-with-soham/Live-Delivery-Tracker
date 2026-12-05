# Local environment and repository setup

**Baseline:** 0.2.0 | Approved specification | Application implementation pending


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

## Database prerequisite
For Day 4 prepare Docker Engine or Docker Desktop with Linux containers and Compose v2. Proposed image for review before use is `mongo:8.0.16`. Map loopback port 27017 and mount a named volume at /data/db. Local MongoDB must be replica set, even single-node for tests (MongoDB multi-document transactions). D4 create compose file using pinned Mongo image, local-only bind, persistent volume, `--replSet rs0`; initialize with `rs.initiate` using host name resolvable by Node and Mongo container; if host Node connects via localhost, configure advertised host and directConnection appropriately for local only. Verify `rs.status()`, primary, transaction smoke and geospatial indexes before ready. Never silently fall back to standalone. Atlas alternative: dedicated DB user, narrow network access, confirm replica-set/transactions supported, no shared test/prod database. Use isolated `live_delivery_test_<runid>` and refuse cleanup unless test prefix.

## Environment contract
Foundation checks use defaults. For later slices copy the package .env.example files to package-local .env files and supply private values locally. Backend PORT=5000, NODE_ENV, MONGO_URI, JWT_SECRET, JWT_ISSUER, JWT_AUDIENCE, CLIENT_ORIGIN, DEMO_MODE (defaults true if absent; false enables registration only in isolated development/test; production must enforce closed registration), optional SEED_ADMIN_EMAIL/PASSWORD only for explicit seed. Client VITE_API_URL (origin only), VITE_SOCKET_URL (origin only), VITE_TILE_URL, VITE_TILE_ATTRIBUTION. Never put secrets in VITE_ variables. Generate secret via `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Validate config with Zod; fail fast on missing/invalid secrets or malformed origins. Canonical local origin http://localhost:5173, API http://localhost:5000/api/v1, socket http://localhost:5000. Device on LAN needs trusted HTTPS for geolocation (localhost exception applies only to device itself).

## Later milestones

Database verification, seed, simulation, readiness and browser commands belong to their respective roadmap slices.
