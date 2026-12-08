# Changelog
All meaningful changes listed here. Proposed docs versions distinct from implemented app release.

## Unreleased - Day 10 lifecycle and operational queries

- Added catalog-driven evaluation of all 17 rules and applied it to transactional PENDING cancellation. Added admin order summaries with global state counts and safe partner and user lists. No new production transition, dependency, schema or index. [Day 10 review](docs/DAY_10_REVIEW.md)

## Unreleased - Day 9 partner availability and idle GPS

- Shared the safe partner profile between identity and availability responses. Added consent-based online status, withdrawal, conditional idle writes, per-partner admission and dispatch eligibility. Verified competing writes, restart behavior and cleanup on isolated Atlas. [Day 9 review](docs/DAY_09_REVIEW.md)

## Unreleased - Day 8 customer orders

- Implemented idempotent creation, scoped listing and detail, and transactional PENDING cancellation with a durable customer notification. Verified the create and cancellation races against Atlas. The maintainer accepted G1. [Day 8 review](docs/DAY_08_REVIEW.md)

## Unreleased - Day 7 authentication security

- Added shared REST authentication, role and ownership checks, strict request validation, bounded credential admission and sanitized security events.
- The approved v0.3.0 logout operation revokes one session across restarts. Existing v0.2.0 sessions require fresh sign-in. The development database now has a sixth collection and 24 indexes. [Verification and G1 review](docs/DAY_07_REVIEW.md)

## Unreleased - Day 6 identity

- Updated the Node 22 runtime pin to 22.23.5 and reran the Day 5 regression suite. Added private-demo registration policy, transactional partner creation, bcrypt login, signed bearer identity and explicit CLI provisioning. [Day 6 review](docs/DAY_06_REVIEW.md)

## Unreleased - Day 5 Express infrastructure

- Added validated configuration, exact-origin CORS, security headers, request limits, structured request logs, sanitized errors, root health/readiness probes and graceful HTTP shutdown. Verified the outage and recovery boundaries documented in the [Day 5 review](docs/DAY_05_REVIEW.md).

## Unreleased - Day 4 database foundation

- Added the Atlas connection lifecycle, five Mongoose models and explicit index initialization and verification. Exercised commit, rollback, duplicate-key atomicity, geospatial lookup and asynchronous TTL deletion on isolated fixtures. [Day 4 review](docs/DAY_04_REVIEW.md)

## Unreleased - Day 3 foundation
- Added the React/Vite/Tailwind shell, local Express listener and two smoke tests. Recovered the scaffold into one Git repository with npm workspaces, one lockfile and root development and CI commands. Verified a clean install, OpenAPI and project contracts, lint, formatting, tests, build and npm audit. See the [Day 3 review](docs/DAY_03_REVIEW.md).

## 0.2.0 - 2026-12-04 (approved pre-implementation contracts)
- Accepted ADR-001 through ADR-011. Changed partner history fields and filter, rejection acknowledgement, join outcomes and order disclosure. Specified private demo registration, GPS admission, queue limits and assignment cap. Updated roadmap dependencies. Static contract evidence is in docs/PROGRESS.md.

## Day 1 review - 2026-12-04
- Recorded the [Day 1 architecture and roadmap review](docs/DAY_01_REVIEW.md), six open findings, approval gates and static contract inventory. Synchronized progress and traceability. Baseline wire contracts remain proposed.

## 0.1.0 — 2026-12-02 (documentation baseline)
- Added PRD, design, architecture, database, REST/socket/state/GPS contracts, security and lifecycle rules.
- Added 30-day roadmap, test matrix, setup/deployment/operations, AI instructions and living documentation workflow.
- Resolved handbook ambiguity with proposed transaction, privacy, auth, idle GPS and versioning decisions; awaiting maintainer approval.
- No application implementation, benchmark, runtime tests or deployment.
