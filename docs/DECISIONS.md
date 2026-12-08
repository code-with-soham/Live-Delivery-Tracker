# Engineering decisions and approval log

**Contract versions** · REST v0.3.0 · State, GPS and socket catalogs v0.2.0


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

## Day 7 session amendment · accepted by maintainer

The v0.2.0 browser logout discarded a local bearer token. R5 required immediate application-controlled invalidation for future subscribers. The API exposed no logout operation, and identical claims issued within one second could produce identical tokens for two logins. On December 7, 2026 the maintainer explicitly approved v0.3.0, including a forced sign-in for legacy sessions. POST /auth/logout durably revokes one random UUIDv4 jti. The unique MongoDB key and TTL keep revocation across process restarts and bound retention. The three non-HTTP catalogs retain their v0.2.0 definitions. Acceptance covers retries, replay, session isolation, expiry, storage outages and the future Socket.IO handoff. [Evidence and migration](DAY_07_REVIEW.md)

## Day 9 implementation notes · December 8, 2026

The existing single-instance policy permits a bounded local rolling attempt counter. Use 4,096 keys as a memory ceiling, reject new keys when full and keep the acceptance floor on DeliveryPartner. A clean withdrawal consumes no GPS attempt. Existing HTTP limits still apply. This sizing choice has no production load evidence. Revisit it and shared admission before any scale-out. [Evidence](DAY_09_REVIEW.md)

## Day 10 scope interpretation · December 8, 2026

The D10 roadmap names admin list APIs. The three OpenAPI admin lists cover orders, partners and users. The separate partner-facing active and historical assignment operations have no explicit D10 assignment in IMPLEMENTATION.md. Their endpoints remain pending despite the broader FR-04 date range. Catalog rules can be tested before persistence exists. Only unreserved PENDING cancellation is executable. [Day 10 review](DAY_10_REVIEW.md)
