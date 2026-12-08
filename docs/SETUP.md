# Local environment and repository setup

**Contract versions** · REST v0.3.0 · State, GPS and socket catalogs v0.2.0


## Day 3 foundation

Use Node 22.23.5 (.nvmrc), npm 11.4.1 and PowerShell 7.4 or later (`pwsh`). If needed, select the pinned Node runtime and run `npm install --global npm@11.4.1` in that Node environment. Verify both versions.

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

Seed, simulation and browser commands belong to their respective roadmap slices.

## Day 5 server startup

Run `npm start -w server` or `npm run dev:server` from the root. npm sets the workspace directory to server, so Node resolves `--env-file-if-exists=.env` to server/.env. Existing process values take precedence. The client uses its own public VITE_ settings, with API and socket URLs as origins.

Set NODE_ENV to development, test or production, PORT to a decimal integer 1–65535, and MONGO_URI to the approved isolated deployment. Use the existing JWT_SECRET generated from at least 32 random bytes and nonempty JWT_ISSUER and JWT_AUDIENCE. The supplied example uses live-delivery-tracker and live-delivery-client. CLIENT_ORIGIN must be one canonical HTTP(S) origin without a path or trailing slash. DEMO_MODE accepts the literal strings true or false, defaults to true, and must be true in production. Seed credentials are optional for this milestone. Configuration errors identify field names only.

With the default port, run `curl.exe -i http://127.0.0.1:5000/health` and `curl.exe -i http://127.0.0.1:5000/ready`. Ctrl+C initiates shutdown. To repeat the isolated live smoke, stop the local listener first, then run `node --env-file=server/.env server/scripts/http-smoke.js` from the root.

## Private demo account provisioning

Use the tested Node 22.23.5 runtime. If a fresh PowerShell resolves a different system runtime, initialize fnm with `fnm env --shell power-shell | Out-String | Invoke-Expression` and run `fnm use 22.23.5`. Check `node -v` and `npm.cmd -v` before installing dependencies. Keep server/.env private and DEMO_MODE=true for the demo.

Provisioning is an explicit operator action on the isolated development database. It requires NODE_ENV=development or test, an allowed development database name, and verified user/profile indexes. For an admin, supply a synthetic email and an independently generated password through SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in the existing ignored server/.env or a private process environment. From the root run `npm.cmd run provision -- admin`. The command creates a new admin or reports an existing matching account. A role conflict fails. Repeating it preserves the existing password and activation state.

For customer and partner, use private JSON on standard input. The following PowerShell 7 example reads the password through a masked prompt and passes it to Node through a pipe. Choose one role per invocation and use a different private password for each account.

```powershell
$demoRole = 'partner'  # or 'customer'
$demoEmail = Read-Host 'Synthetic demo email'
$demoName = Read-Host 'Display name (2 to 80 characters)'
$demoPassword = Read-Host 'Demo password' -AsSecureString
$demoInput = @{
  name = $demoName
  email = $demoEmail
  password = [System.Net.NetworkCredential]::new('', $demoPassword).Password
}
try {
  if ($demoRole -eq 'partner') { $demoInput.vehicleType = 'bike' }
  $demoInput | ConvertTo-Json -Compress | npm.cmd run provision -- $demoRole
} finally {
  $demoInput.Clear()
  $demoPassword.Dispose()
  Remove-Variable demoInput, demoPassword
}
```

Supported vehicle types are bike, scooter, car and van. Pass only the role as a command argument. Supply credentials at the prompt. Keep shell tracing off. JSON exists transiently in process memory. Choose a password of at least eight Unicode characters and at most 72 UTF-8 bytes. The CLI applies the same checks and bcrypt cost as HTTP registration.

Run `npm.cmd run test:auth:db` for the isolated fixture suite. For ordinary demo use, start the server with `npm.cmd start -w server`; POST JSON email/password to /api/v1/auth/login and keep the returned token private. Send it in an Authorization Bearer header to GET /api/v1/auth/me.

## Day 7 local cutover

Use Node 22.23.5 and npm 11.4.1. Stop the old single process, run `npm.cmd run db:indexes` and `npm.cmd run db:verify` against the approved development replica set, then start the v0.3.0 server on loopback. Existing accounts sign in again because old tokens have no jti. No account backfill is needed. Run `npm.cmd run test:security:db` for the disposable real-DB session suite. Set AUTH_COUNTER_CAPACITY (1–16384, default 4096 per map) and AUTH_MAX_CONCURRENT (1–4, default 2) only in the backend environment. Each auth attempt budget is 10 per 15 minutes, shared across credential routes.

Run `npm.cmd run test:orders:db` from the root with the existing development replica-set environment, Node 22.23.5, npm 11.4.1 and PowerShell 7. The suite needs the configured loopback listener port free and creates five UUID-prefixed fixture collections. It checks live DTOs with PowerShell Test-Json. The normal development server uses the existing six collections and indexes. [Day 8 verification](DAY_08_REVIEW.md)

## Day 9 partner smoke test

From the root, use Node 22.23.5, npm 11.4.1, PowerShell 7, the existing isolated development replica set and a free configured loopback port. Run `npm.cmd run test:partners:db`. No new dependency, environment variable, persistent account or index is required. The test creates six uniquely prefixed collections, provisions a temporary partner, restarts the listener and connection, then drops only successfully created fixtures and checks collection listings. Never point it at production.

## Day 10 lifecycle integration

Use the existing development replica set, pinned Node/npm and PowerShell 7. Keep the loopback port free and run `npm.cmd run test:lifecycle:db` from the root. The command extends the order harness with a separate run prefix and controlled read fixtures. Five owned collections are created and independently checked for removal. Run other HTTP suites sequentially. No additional environment setting or permanent account is required.
