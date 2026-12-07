# Day 6 · Runtime patch and private-demo identity

**Verified on 2026-12-06.** Day 6A passed the previous 66 offline tests on Node 22.23.5 before authentication work began. Day 6B passed 101 offline tests and the isolated Atlas authentication suite. Day 5 checkpoint was `bc739e8` on clean main. G1 and FR-02 remain open.

## Runtime and dependencies

The initial shell still selected Node 22.20.0. The maintainer installed Node 22.23.5 through fnm. Verification selected that installation explicitly and confirmed npm 11.4.1. The root and both workspace engine pins, three root-lockfile engine entries, .nvmrc and current runtime guidance were updated. The existing CI workflow already reads .nvmrc. Historical review evidence retains its original version.

Node 22.23.5 is the November 11 LTS security release. The announced next Node 22 security update is due on or shortly after December 9. npm audit checks known dependency advisories independently of the Node executable. The stricter engine install passed. bcrypt 6.0.0 supports Node >=18, jsonwebtoken 9.0.3 supports Node >=12, and Mongoose 9.13.2 / driver 7.9.1 require >=20.19.0. Three serial native bcrypt cost-12 samples on this Windows x64 machine took 223, 232 and 229 ms to hash and 246, 223 and 232 ms to compare. These are local observations. [Official release](https://nodejs.org/en/blog/release/v22.23.5) · [December announcement](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)

## Implemented HTTP surface

| Operation | Success | Failure evidence |
|---|---|---|
| POST /api/v1/auth/register · post_auth_register | 201, token + user + nullable partnerProfile | Private demo 403 REGISTRATION_CLOSED. Invalid input/role 400 VALIDATION_ERROR. Concurrent duplicate 409 DUPLICATE_EMAIL |
| POST /api/v1/auth/login · post_auth_login | 200, token + user + nullable partnerProfile | 400 malformed body. 401 INVALID_CREDENTIALS for wrong password, absent email or inactive account |
| GET /api/v1/auth/me · get_auth_me | 200, current user + nullable partnerProfile | 401 AUTH_REQUIRED for absent bearer header. 401 INVALID_TOKEN for invalid token or unavailable account |

Success uses ok=true and data. Errors use ok=false and error.{code,message,requestId}. The user projection is id, name, role and isActive. Partner identity includes id, userId, name, vehicleType, isOnline, isAvailable, nullable activeOrderId and nullable lastLocationAt. Responses use no-store and the Day 5 sanitized logging policy.

Registration checks closure before account lookup. Only explicit open mode in development/test with an approved database name permits customer and partner creation. Strict request schemas reject unknown fields and require vehicleType only for partners. Email is trimmed and lowercased. Name bounds are 2–80 Unicode code points after trimming. Passwords require eight code points and at most 72 UTF-8 bytes. Password whitespace is significant. Cost-12 hashing happens before the transaction and the hash is omitted from default queries. Login alone opts into its projection. The partner account, including the initially offline profile without a location, commits before token issuance.

The JWT is HS256, with a 24-hex user ID subject, role, configured issuer and audience, issued time and two-hour expiration. The bearer boundary verifies the signature, claims and lifetime, then reads current identity from MongoDB. A successful login does not confer authorization to future order resources. Day 7 owns RBAC, ownership checks and auth-specific admission controls.

## Provisioning

From the root, `npm.cmd run provision -- admin` reads SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD. For `customer` and `partner`, pipe a private JSON object into `npm.cmd run provision -- <role>`. It accepts name, email, password and, for partners, vehicleType. The role is chosen by the operator. The [masked-input instructions](SETUP.md#private-demo-account-provisioning) avoid command-line passwords. Production targets fail closed. Existing matching accounts retain their passwords, role and activation. Conflicting roles fail. Server startup never invokes provisioning. All accounts created during verification lived only in run-owned fixture collections.

## Command and acceptance record

PowerShell commands below ran with the fnm installation first on PATH. Exit 0 unless indicated.

| Gate and exact command | Outcome |
|---|---|
| `node -v`, `npm.cmd -v` | v22.23.5 / 11.4.1 |
| A: `npm.cmd ci --engine-strict`; B: `npm.cmd ci` | 395 packages installed, 404 audited in each clean install |
| A and B: `npm.cmd run contracts:check` | OpenAPI valid, all 13 examples passed, 26 operations, seven events, nine states, 17 transition rules |
| A and B: `npm.cmd run lint`, `npm.cmd run format:check` | Both workspaces passed final lint and format checks |
| A and B: `npm.cmd test` | A: 66/66. B: 101/101 across seven files, including 35 new identity cases. Zero skipped |
| A and B: `npm.cmd run build` | Vite emitted client assets from 14 modules. Server entry syntax checks passed |
| A and B: `npm.cmd audit`, `npm.cmd ls --all` | Zero known package vulnerabilities. Dependency tree resolved |
| A and B: `npm.cmd run db:verify` | live_delivery Atlas replica set, MongoDB 8.0.39 patch build. All 22 indexes verified |
| `npm.cmd run test:auth:db` | Six live scenario groups and cleanup passed. Two randomly named collections created and removed |
| `npm.cmd run test:db` | All ten Day 4 checks passed, including commit, rollback and cleanup of five fixture collections |
| `node --env-file=server/.env server/scripts/http-smoke.js` | health 200, ready 200, unknown 404, disconnected ready 503, health 200, graceful shutdown |
| Real startServer probe via `node --env-file=server/.env --input-type=module` | Supplied private configuration: register 403 REGISTRATION_CLOSED, unknown login 401 INVALID_CREDENTIALS, me without token 401 AUTH_REQUIRED. All three no-store |
| `npm.cmd run provision -- invalid` | Expected exit 1. Rejected invalid CLI role before opening the DB |
| `git diff --exit-code HEAD -- docs/contracts`, `git diff --check`, `git diff --cached --check` | Contract JSON and checker unchanged, tracked and staged whitespace checks passed. New file whitespace checked separately |
| `git check-ignore server/.env client/.env`, `git ls-files -- server/.env client/.env` | Both ignored and untracked. Scan of client/dist for configured backend secrets returned no matches |

The concurrent signup fixture submitted two case variants of one email. Exactly one committed, the second returned 409, and an ordinary user query excluded passwordHash. A database validator in the run-owned partner collection deliberately rejected a profile insert after the user insert. Both registration and provisioning rolled back the user. A real bcrypt comparison succeeded against the stored hash. Each provisioned role logged in and retrieved its approved identity DTO. Reprovisioning with another password preserved the original. A role mismatch failed. Deactivation and deletion invalidated current identity access. Captured logs passed checks for synthetic passwords, tokens and email.

During development two new offline tests failed. The password helpers now consistently return rejected promises on validation failure, and the missing-expiration fixture now omits the field before signing. A formatter check initially flagged the test file. The final tests, formatter and lint passed.

**Acceptance checklist.** Runtime installation, pin synchronization, strict engine/native dependency checks and all 66 regression cases passed. HTTP validation, registration closure, admin rejection, bcrypt limits, DTO redaction, partner atomicity, duplicate signup, generic failure, JWT claim checks, active-account lookup, trusted provisioning, temporary Atlas integration, credential protection, unchanged contracts and documentation synchronization passed. FR-01 and T01–T03 are verified for this backend slice. Hosted CI and the seven-day TTL monitor test were unrun this session. TTL implementation was outside the change.

## Files and handoff

New backend files are server/src/auth/{routes,service,accounts,validation,password,token}.js, server/scripts/provision.js and server/tests/{auth.test,auth.integration}.js. Updated server/src/{app,server}.js, server/src/config/db.js, server/src/middleware/errors.js, the three package manifests, root lockfile and .nvmrc. Updated README, CHANGELOG and docs/{SETUP,DEPENDENCIES,API,ARCHITECTURE,DATABASE,SECURITY,DECISIONS,TESTING,IMPLEMENTATION,OPERATIONS,DEBUGGING,DEPLOYMENT,TRACEABILITY,PROGRESS} and added this review.

The 120/minute per-IP HTTP guard remains the current admission boundary. Keep the service on loopback pending Day 7's auth-specific throttling and authorization checks. Logout removes the browser's copy of the token. A copied token can continue to work until expiry while the account is active. No persistent demo accounts were provisioned, and no release was deployed. Suggested commits are `chore(runtime): update Node.js LTS security patch and verify regression gates` and `feat(auth): implement secure identity JWT and controlled demo provisioning`.

## Interview guide

| Concept | How it applies here and the failure it prevents | Evidence from Day 6 |
|---|---|---|
| Authentication and authorization | Login establishes who is calling. A later order service must decide whether that person can read a particular delivery. Identity alone cannot grant ownership. | Login and current identity passed for all three roles. The FR-02 authorization gate remains planned. |
| Hashing, encryption and plaintext | Encryption can recover an original secret with a key. bcrypt stores a verifier for password comparison. A plaintext database leak would immediately reveal reusable credentials. | Atlas persisted a cost-12 hash distinct from the input and bcrypt verified it. Ordinary reads excluded it. |
| Salt and cost | bcrypt generates a new salt for each hash. Cost 12 increases the work per guess and the work required for a valid login. | The same password produced different hashes; local hash/compare timings are recorded above. |
| bcrypt's input limit | bcrypt uses up to 72 bytes. A Unicode character may occupy several UTF-8 bytes. Accepting longer passwords could make two different inputs equivalent. | A 72-byte multibyte input verified and an additional byte was rejected. Spaces retained their meaning. |
| JWT header, payload and signature | The header identifies the algorithm. The payload carries readable identity claims. The signature lets the server detect a change. GPS, email and passwords do not belong in those claims. | The signer emits an allowlisted payload and HS256 verification rejected tampered and unsigned tokens. |
| Issuer, audience, subject and expiration | Issuer identifies the token producer, audience its intended recipient, subject the user, and expiration its deadline. These checks keep tokens scoped to this application and time window. | Wrong issuer or audience, malformed subjects, expired tokens, and invalid lifetime cases failed. |
| Signing, decoding and verification | Signing creates an authenticated token. Decoding can read claims without proving who wrote them. The server uses verification before an account lookup. | Tests rejected an incorrectly signed token, a changed signature and an unsupported algorithm. |
| Bearer credentials | Possession permits use of a valid token. A pasted bearer token in a log could allow another caller to act as its subject. | The header parser rejected missing or malformed credentials; response and log checks covered private values. |
| Expiration and revocation | Expiration is the scheduled two-hour cutoff. Revocation would invalidate a previously issued token earlier. Client logout alone cannot revoke a copied token. | Expired-token tests passed. The implementation has no per-token revocation store or refresh flow. |
| Account deactivation | A signed token can outlast an account's eligibility. Checking the current DB record allows the backend to deny a deactivated or deleted user. | Inactive login and GET /auth/me after deactivation or deletion returned 401. |
| Admin creation and mass assignment | A public caller cannot choose admin, isActive or passwordHash. Strict schemas reject extra keys, and persistence constructs explicit fields. Accepting arbitrary fields would let the caller control identity state. | Open-mode admin, invalid role, activation and hash-injection cases were rejected before insertion. |
| Account enumeration | Distinct “unknown email” and “wrong password” responses could reveal membership. Login uses one public error and a cost-12 comparison for missing users. | Unknown, inactive and wrong-password requests returned the same code and message. Network timing equality is unverified. |
| Transactions | A partner needs a user and one profile. If only the first write survived a failure, that account could log in without its operational profile. | A forced second-write rejection left zero user records for that email on Atlas. |
| Database uniqueness | Two signups can both pass an application existence check. The unique index arbitrates the race at insertion after normalization. | Two concurrent case variants produced one account, one 201 and one 409. |
| Controlled provisioning | A local operator can create synthetic roles while public registration stays closed. A repeat invocation must preserve existing credentials and privileges. | Disposable admin, partner and customer provisioning succeeded. Role conflict and repeat behavior were checked. |
| Runtime and npm security | npm audit checks known package vulnerabilities. Node's own HTTP, TLS and native code ship in the runtime and receive separate patches. | Verified the official runtime release and executable, strict-engine clean install and native bcrypt separately from both zero-finding npm audits. |
