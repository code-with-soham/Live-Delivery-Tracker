# 30-day implementation roadmap and release gates

**Contract versions** · REST v0.3.0 · State, GPS and socket catalogs v0.2.0


3–5 focused hours/day as in handbook; schedule is an estimate, not deadline. Backend first, then real-time backend, then UI. Each day: read requirements, implement bounded scope, run relevant tests, review diff, update docs and PROGRESS, commit after human review. No day marked done without evidence. If a gate fails, do not skip ahead.

| Day | Task / deliverable | Acceptance gate | Suggested commit |
|---|---|---|---|
| D1 | Review PRD, source gaps, defaults, backlog | Approve scope/decisions; no code | docs: baseline PRD |
| D2 | Trace architecture/state/wire contracts | Review 9 states, 26 API ops, 7 events, role boundaries | docs: review contracts |
| D3 | Scaffold Git, npm projects, pinned tools, lint, CI | Clean workspace install, lint, format, tests, build, OpenAPI and examples, ignore checks ([review](DAY_03_REVIEW.md)) | chore: scaffold tooling |
| D4 | Atlas development replica set, five models and additive index initialization ([local execution evidence](DAY_04_REVIEW.md)) | Transaction smoke, unique/geo/TTL indexes verified | feat(db): models and indexes |
| D5 | Express app/error/health/readiness/config | [Verified Day 5](DAY_05_REVIEW.md) · health 200, readiness 503 when down, errors sanitized | feat(server): infrastructure |
| D6 | Auth/register/login/private provisioning | [Verified T01–T03](DAY_06_REVIEW.md), including the public admin restriction | feat(auth): identity |
| D7 | RBAC + validation + token/rate rules | T04, T05, T20; no hash leaks | feat(auth): access control |
| D8 | Order creation/detail/list and PENDING cancellation | T06,T07,T11; idempotency and ownership | feat(orders): customer APIs |
| D9 | [Partner availability/profile/idle fix](DAY_09_REVIEW.md) | T08 and T09 verified locally for REST | feat(partner): availability |
| D10 | [State machine and admin list APIs](DAY_10_REVIEW.md) | T11 policy verified locally, PENDING cancellation and admin lists exercised on Atlas | feat(orders): lifecycle |
| D11 | $near geo search, Haversine and index verify | T10: sorted radius/freshness | feat(dispatch): geo search |
| D12 | Order queue, transactional assign, reserved cancellation + release + versions | T12,T13,T14 race/abort | feat(dispatch): atomic reservation |
| D13 | Reject/unassign/expiry/fail and notifications | T15,T16,T24; no stale offer acceptance | feat(dispatch): recovery |
| D14 | Postman/Bruno flow and backend gate | Lifecycle REST workflow, negative checks | test(api): lifecycle integration |
| D15 | Socket server auth, user room, event validators | T17,T18,T20; expiry and room ACL | feat(socket): authenticated rooms |
| D16 | Active GPS shared ingestion using existing order queue; REST/socket parity | T19,T21,T22; store then emit | feat(tracking): GPS service |
| D17 | Join snapshot, monotonic reducer contract, terminal eviction | T23,T25; join/terminal race | feat(tracking): durable sync |
| D18 | Synthetic simulator and backend RT gate | T18,T22,T23,T25,T26; GPS parity, commit-before-disconnect recovery and plausible path | test(tracking): simulator |
| D19 | React router, auth context, REST/socket wrappers | Protected role routes, expiry, logout | feat(client): auth shell |
| D20 | Customer order + admin dispatch screens | create/assign from UI, conflict feedback | feat(client): order and dispatch |
| D21 | Partner dashboard, GPS hook, status buttons | T27; consent and cleanup | feat(client): partner workflow |
| D22 | Leaflet maps, pins, icons, trail | T28; stable map instance | feat(map): map components |
| D23 | Customer tracking, stale/connection, follow | T23,T28,T29; durable snapshot | feat(map): live tracking |
| D24 | Full three-role workflow integration | T30; separate profiles | feat: integrate delivery flow |
| D25 | Notifications UI, historical replay | T24,T31; TTL cutoff | feat(client): notifications and history |
| D26 | UX failure states, keyboard/mobile | T27–T29, T32 | fix(ui): resilient UX |
| D27 | Security/race audit and dependency review | T01–T05,T12,T17–T22,T25; no critical issue | security: audit and harden |
| D28 | Automated full suite, load evidence | T30–T34; record actual metrics | test: release verification |
| D29 | Deploy optionally, local mandatory | T35,T36; HTTPS WSS, fallback, rollback | chore(deploy): demo readiness |
| D30 | README/demo video/interview release | All gates, docs synced, tag after approval | docs: release evidence |

## Gates
G0 D1–2: requirements/decisions reviewed, contracts consistent. G1 D3–7: environment + auth + readiness. G2 D8–14: lifecycle REST and 100 assignment race repetitions; no UI until core backend passes. G3 D15–18: room isolation, persistence, reconnect and terminal tests. G4 D19–26: UI, live tracking, full role workflow. G5 D27–30: security, automation, load baseline, reproducible local demo and optional cloud. Mark blocked if prerequisites missing; update plan when estimates change. Never hide failures or skip a security gate to meet the 30-day estimate.

Day 7 passed the local foundation checks under the approved REST v0.3.0 session amendment. The maintainer accepted G1 on December 8, 2026. T04, T05 and T20 have partial feature evidence. Day 8 implemented and verified customer order creation with idempotency, own list/detail and PENDING cancellation. G2 is in progress. [Day 8 evidence](DAY_08_REVIEW.md) [Gate checklist](DAY_07_REVIEW.md)
