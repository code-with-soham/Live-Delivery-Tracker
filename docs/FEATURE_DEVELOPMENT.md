# Vertical feature slices and engineering playbook

**Baseline:** 0.1.0 · 2026-12-02 · Proposed, not implemented


Each slice starts from contract and acceptance, ends with tests and doc sync. Implement dependencies in order; no giant generated repository.

| Slice | Server work | Client work (after backend gate) | Requirements |
|---|---|---|---|
| F1 Identity | User/profile transactions, admin seed, JWT/RBAC/validators | login/register, role routes | FR-01/02 |
| F2 Orders | create key/hash, list/detail, cancel, DTO projection | customer form/history | FR-03/04 |
| F3 Partner | availability consent/fix, idle ingestion, active/history | permission/availability/offer | FR-05 |
| F4 Dispatch | geo search, conditional reservation, unique indexes | admin nearby, assignment | FR-06/07 |
| F5 Lifecycle | table/CAS, expiry, release, fail | stepper, transition buttons | FR-08/16 |
| F6 GPS | shared location service, order lock, snapshot/history | watcher, cadence, live map | FR-09/10/11/14 |
| F7 Notifications | transactional insert, user room, read APIs | bell/toasts/persisted list | FR-13 |
| F8 Resilience | readiness/metrics, simulator, negative tests | stale/offline/recovery/accessibility | FR-12/15/18 |
| F9 Release | deploy configs, evidence and rollback | demo and README | FR-17 |

For each task: select requirement and test IDs; inspect files; propose changed contracts first; implement validators and service with tests, thin controllers/socket adapter, then UI. No stubs presented as finished. Test negative authorization and concurrency for mutations. Review diff for unrelated changes, update traceability, progress and changelog. Use [task template](templates/TASK.md). If a new feature expands scope, create ADR and update PRD before implementation. Do not code post-MVP features without approval.
