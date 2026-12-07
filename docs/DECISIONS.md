# Engineering decisions and approval log

**Baseline:** 0.2.0 | Approved specification | Day 4 database foundation verified


The maintainer approved ADR-001 through ADR-011 and Day 1 resolutions on 2026-12-04.

| ID | Decision | Rationale / trade-off |
|---|---|---|
| ADR-001 | Single-node modular monolith; JS ESM | Matches handbook and affordable deployment; not horizontally safe |
| ADR-002 | Required replica-set transactions | Strong cross-document invariants; local setup more involved |
| ADR-003 | JWT Bearer, 2h access token, sessionStorage | Cross-origin demo, reload works; XSS risk, no refresh token, re-login on expiration |
| ADR-004 | REST authoritative mutations; Socket.IO tracking/notifications | Avoid duplicate state mutation paths; REST GPS fallback shared service |
| ADR-005 | Idle vs active GPS; order-scoped snapshots/epoch | No pre-accept or post-terminal live leak; extra state |
| ADR-006 | No reassignment after pickup; admin failure recovery | Avoid custody ambiguity; manual operational resolution outside app |
| ADR-007 | 7-day order-specific history for owner/admin | Portfolio replay but privacy risk; disclose and enforce cutoff; no public history |
| ADR-008 | One process serializes order join/mutation/emission | Avoid terminal/join race; must redesign for multi-instance |
| ADR-009 | No MCP required in runtime | Keep dependencies, secrets and external access bounded |
| ADR-010 | /api/v1 prefix, strict canonical JSON contracts | Explicit versioned baseline, differs from handbook /api |
| ADR-011 | Server-stamped receipt freshness; client sample time ordering; 3s client cadence | Keep stale detection and abuse control coherent |

See [ADR details](adr/0001-baseline.md). Use a private synthetic demo with seeded accounts and server-side closed registration. Use a local single-node replica set for reproducible development. Day 3 uses npm workspaces with one root lockfile. See the [dependency matrix](DEPENDENCIES.md). D4 verifies transactions and indexes. For Day 4 the maintainer authorized the supplied isolated Atlas development replica set. The local single-node fallback and later hosting review remain planned. See [the database foundation decision](adr/0002-database-foundation.md).

On 2026-12-06 the maintainer approved the bounded upgrade from Node 22.20.0 to the Node 22.23.5 security release. npm 11.4.1 and package pins were retained. Day 6A passed all 66 previous tests before identity changes. The release and regression evidence are in the [Day 6 review](DAY_06_REVIEW.md).
