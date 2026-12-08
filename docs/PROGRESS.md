# Living project status and session log

**REST baseline** v0.3.0. Day 10 lifecycle policy, PENDING cancellation and admin lists verified locally against isolated fixtures.


## Current snapshot
Day 1 decisions accepted. Day 2 contract reconciliation checked locally. Day 3 passed its local acceptance checklist on an isolated clean install. Day 4 verified five database models, index metadata and transaction outcomes on isolated Atlas. Day 5 verified HTTP startup, request handling, database outage behavior and shutdown. Day 6 verified the Node security patch, private registration policy, bcrypt/JWT identity and controlled provisioning. Hosted CI remains unverified for this slice.

| Gate | Status | Evidence / next action |
|---|---|---|
| G0 requirements | Verified (documentation) | Approved decisions and Session 002 contract checks |
| G1 foundation/auth | Accepted by maintainer, December 8, 2026 | [Day 3–7 local gate evidence](DAY_07_REVIEW.md) |
| G2 backend | In progress | D8–14 |
| G3 realtime | Planned | D15–18 |
| G4 frontend | Planned | D19–26 |
| G5 release | Planned | D27–30 |

## Day/task tracker
- [x] D01 - Verified. Maintainer approved the recorded review.
- [x] D02 - Verified for documentation and contract examples. See Session 002.
- [x] D03 - Verified locally. See [Day 3 review](DAY_03_REVIEW.md) and Session 004.
- [x] D04 — Verified on the isolated Atlas development replica set. See [Day 4 review](DAY_04_REVIEW.md).
- [x] D05 — Verified locally, including live Atlas probes. See [Day 5 review](DAY_05_REVIEW.md).
- [x] D06 — Verified. [Runtime and identity evidence](DAY_06_REVIEW.md).
- [x] D07 — Local verification complete. G1 accepted by the maintainer on December 8, 2026.
- [x] D08 — Verified locally. [Customer order and race evidence](DAY_08_REVIEW.md).
- [x] D09 — Verified locally for REST. [Partner and GPS evidence](DAY_09_REVIEW.md).
- [x] D10 — Verified locally within scope. [Rules and admin queries](DAY_10_REVIEW.md).
- [ ] D11 — Planned; see IMPLEMENTATION.md
- [ ] D12 — Planned; see IMPLEMENTATION.md
- [ ] D13 — Planned; see IMPLEMENTATION.md
- [ ] D14 — Planned; see IMPLEMENTATION.md
- [ ] D15 — Planned; see IMPLEMENTATION.md
- [ ] D16 — Planned; see IMPLEMENTATION.md
- [ ] D17 — Planned; see IMPLEMENTATION.md
- [ ] D18 — Planned; see IMPLEMENTATION.md
- [ ] D19 — Planned; see IMPLEMENTATION.md
- [ ] D20 — Planned; see IMPLEMENTATION.md
- [ ] D21 — Planned; see IMPLEMENTATION.md
- [ ] D22 — Planned; see IMPLEMENTATION.md
- [ ] D23 — Planned; see IMPLEMENTATION.md
- [ ] D24 — Planned; see IMPLEMENTATION.md
- [ ] D25 — Planned; see IMPLEMENTATION.md
- [ ] D26 — Planned; see IMPLEMENTATION.md
- [ ] D27 — Planned; see IMPLEMENTATION.md
- [ ] D28 — Planned; see IMPLEMENTATION.md
- [ ] D29 — Planned; see IMPLEMENTATION.md
- [ ] D30 — Planned; see IMPLEMENTATION.md

## Session 000 — documentation baseline
- Scope: source review, product requirements, contracts, engineering docs, templates.
- Evidence: document bundle generated; no runtime commands/tests executed against app.
- Open decisions: see DECISIONS.md; versions/provider terms unverified.
- Next: D1 human review and coding agent audit. Append next session using templates/SESSION.md; include commands, actual outcomes, changed docs, unresolved issues and next action.

## Session 001 - 2026-12-04

Day 1 documentation audit. See [review](DAY_01_REVIEW.md) for commands, outcomes, six findings and proposed roadmap gates. Updated PROGRESS, TRACEABILITY and CHANGELOG. Static inventory passed. Runtime checks unavailable in the documentation-only folder. No Git SHA available. G0 awaits maintainer review, then D2 contract reconciliation. docs checked; no contract changes

## Session 002 - Day 2 contract reconciliation

Maintainer approved the Day 1 recommendations. Updated PRD, ADR/decision log, API and socket contracts, GPS/state policies, architecture, data model, security, UX, setup/deployment, roadmap, testing, traceability, README and changelog. R1 through R6 map to the cases in TESTING.md.

Ran `& ./docs/contracts/check-day2.ps1` in PowerShell 7.6.9. Exit 0. All 13 positive/negative schema examples passed, as did JSON parsing, internal reference checks, route bindings, catalog counts (26 operations, seven events, nine states, 17 transition rules) and selected policy assertions. Application lint/build, HTTP/socket integration, concurrency and E2E checks remain unrun because there are no application manifests, handlers or fixtures. Full OpenAPI specification lint was not run. `git status --short --branch` reported no local Git repository. Next: D3 tooling and version pinning.

## Session 003 - Day 3 foundation

Node 22.20.0, npm 11.21.3, Windows. Separate private ESM packages with exact dependencies, lockfiles, ESLint, Vitest, env examples, Express listener, React/Vite/Tailwind shell and GitHub Actions workflow. See SETUP for normal entry points. NFR-07 foundation only; docs checked; no contract changes.

Commands and results:
- Initial npm 11.4.1 development installs failed with an internal edgesOut resolver error. Installed npm 11.21.3 in ignored local tooling. From each package, used node ../node_modules/tooling/node_modules/npm/bin/npm-cli.js as the npm executable.
- Both packages: npm ci --strict-peer-deps --no-fund --no-audit, npm run format, npm run lint, npm run test, npm run build, npm ls --depth=0 all exited 0. One client rendering test and one server HTTP test passed. Server build checked syntax; client build emitted HTML, CSS and JS.
- Vite preview served built HTML and its JS asset over loopback. bcrypt successfully hashed and compared a synthetic fixture despite npm's install-script advisory.
- & ./docs/contracts/check-day2.ps1 exited 0. Thirteen schema examples plus catalog checks passed.
- git status --short --branch found no repository; git init -b main returned permission denied creating .git. No commit or push. Hosted CI, DB, E2E and feature tests unrun. Next module: D4 local replica set, transaction smoke and index verification.

## Session 004 - 2026-12-04, Day 3 recovery

Recovered the original brief and preserved the client and server scaffolds. Initialized Git on main, consolidated the workspaces, set the tested npm pin, and completed formatting, CI and OpenAPI validation. The clean candidate passed install, contract, lint, format, both smoke tests and build. Final npm audit found zero known vulnerabilities. The [review](DAY_03_REVIEW.md) records commands, earlier failures, tool versions and remaining external checks. NFR-07 foundation only. Hosted CI awaits publication. D4 is planned and G1 is in progress. docs checked; no contract changes

## Session 005 - 2026-12-05, Day 4 database foundation

Verified the isolated Atlas database, five models, 17 declared indexes plus five default indexes, two-collection commit, explicit abort, duplicate-key rollback, isolated cleanup and TTL deletion. The clean install and offline gates passed. The first live run's cleanup verification failed on an unsupported Atlas catalog filter. Readback confirmed cleanup and the revised suite passed. G1 remains in progress. Day 5 requires a separate instruction. See [Day 4 review](DAY_04_REVIEW.md) for exact commands, counts and limitations. docs checked; no contract changes

## Session 006 - 2026-12-06, Day 5 Express infrastructure

Verified configuration, middleware, error mapping, liveness, readiness, safe logs and graceful shutdown. All 66 offline tests passed (22 existing, 44 new). The live read-only smoke returned health 200, ready 200 and unknown route 404, then ready 503 and health 200 after disconnecting its own DB connection. FR-18, NFR-04 and NFR-07 have partial evidence. Day 6 requires separate approval. See [Day 5 review](DAY_05_REVIEW.md) for commands, recovered failures and the existing runtime patch concern. docs checked; no contract changes

## Session 007 - 2026-12-06, Day 6 runtime and identity

Verified Node 22.23.5 and npm 11.4.1. All 66 prior offline tests passed before implementation. The final offline suite passed 101/101. Atlas verified the signup race, partner rollback, all-role login/me, safe provisioning and cleanup. The ten Day 4 DB checks and Day 5 HTTP smoke passed again. FR-01 and T01–T03 verified on disposable fixtures. No persistent demo credentials were created. G1 remains in progress. [Day 6 review](DAY_06_REVIEW.md). docs checked; no contract changes

## Session 008 — December 7, 2026 · Day 7 security and G1

Started from clean Day 6 HEAD 4605c40. The maintainer approved v0.3.0 after the security audit. Added one REST logout operation and two contract examples. All 26 existing operation definitions and the other three catalogs match HEAD. Verified persistent revocation, RBAC, ownership policies, auth limits and safe failures. 123/123 offline tests, 15 contract examples, six-collection index verification, transaction and auth suites, cross-process logout, both TTL checks, fixture cleanup and loopback smoke passed. FR-02 and T04/T05/T20 remain partial for later endpoints and sockets. G1 awaits maintainer acceptance. [Complete review](DAY_07_REVIEW.md)

## Session 009 — December 8, 2026 · Customer orders

The maintainer accepted G1 and authorized Day 8. Clean starting HEAD was 06754ad. G2 is in progress. Four customer order operations passed local HTTP and isolated Atlas checks. The offline suite passed 157/157, including 34 Day 8 cases. Four simultaneous identical creates yielded one order. Three same-version cancellations yielded one committed transition and notification. An injected notification collision rolled back the order. All five order-suite fixture collections were removed. FR-03/T06 verified locally. FR-02, FR-04 and T04/T07/T11 retain future cases. Day 9 awaits separate authorization. [Full review](DAY_08_REVIEW.md). docs checked; no contract changes

## Session 010 — December 8, 2026 · Partner availability and idle GPS

Started from clean Day 8 HEAD 19849df. Verified T08 and T09 for REST. All 157 earlier tests and 43 new tests passed. Atlas confirmed the 2,500 ms boundary across the shared write paths, persistence after reconnect, one winner for competing fixes, withdrawal and reservation restrictions. All 26 sampled responses passed schema validation and six owned collections were removed. FR-05 remains in progress pending T27. G2 remains in progress. Day 10 awaits approval. [Evidence and limitations](DAY_09_REVIEW.md). docs checked; no contract changes

## Session 011 — December 8, 2026 · State machine and admin reads

Started from clean Day 9 HEAD 9b07631. The baseline passed 200/200 offline tests and the final run passed 242/242. T11 covered all 17 rules as policy. PENDING cancellation committed once under contention and rolled back on notification failure. T04/T07 gained admin access, filter, count and projection evidence. Atlas validated 34 responses and confirmed removal of all five owned lifecycle collections. FR-02, FR-04, FR-08 and G2 remain in progress. Partner-facing active/history routes, assignment and release remain deferred. Day 11 awaits authorization. [Full evidence](DAY_10_REVIEW.md). docs checked; no contract changes
