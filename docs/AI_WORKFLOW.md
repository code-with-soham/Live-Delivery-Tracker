# GPT-6.2 coding workflow and living documentation

**Baseline:** 0.1.0 · 2026-12-02 · Proposed, not implemented


Use your chosen GPT-6.2 high-reasoning coding configuration. Agent must have the repo files in context or connected workspace; chat alone does not modify your local files. Root AGENTS.md contains mandatory instructions. Work task-by-task, human reviews and runs/inspects tests; exact tool access depends on coding environment. Do not rely on model name for permissions or correctness.

## First session prompt
```text
You are my senior MERN and realtime geospatial pair engineer for LIVE DELIVERY TRACKER.
Read root AGENTS.md, README.md, docs/PRD.md, SOURCE_REVIEW.md, DECISIONS.md,
PROGRESS.md, IMPLEMENTATION.md, and relevant contracts under docs/contracts/.
This repository is documentation-only. Do not generate application code yet.
Audit baseline for contradictions, privacy, concurrency, API/event compatibility,
and setup blockers. List proposed changes, affected docs and tests. Do not change
scope without my approval. Start D1 only; update PROGRESS and CHANGELOG with
review findings and actual evidence. Give next bounded task, not the whole repo.
```

## Every coding session
```text
Read AGENTS.md and current PROGRESS/PRD/contracts plus actual git diff and lockfiles.
Task: [Dxx / FR-xx / Txx]. Implement only [scope].
Before editing, state plan, files, invariants and tests. Ask only for material changes.
Follow contract names and shared services; no unrelated packages/refactors.
Run applicable lint, unit, integration, contract and security tests. Record exact
commands and outputs; if unavailable mark unverified and explain.
Update affected docs, PROGRESS, TRACEABILITY, CHANGELOG in the same change.
Return changed files, tests, doc changes, unresolved risks, suggested commit,
and next task. Do not commit/push/deploy unless I explicitly request it.
```

## Review prompts
- Concurrency: inspect transactions, indexes, CAS, rollback, join/terminal serialization; add repeatable races T12–T14/T25.
- Contract: compare Express routes/Zod/socket payloads and actual client consumers to JSON specs; identify drift before edits.
- Security: test admin escalation, IDOR, expiry, cross-room leaks, GPS flood, redaction, and historical cutoff; no secrets in prompt.
- Debug: give exact error/command, version and redacted logs; explain root cause, smallest fix and regression test.
- End-session: inspect git diff, docs and test evidence; mark status honestly and propose next task.

## Docs update map (every PR)
| Change | Update |
|---|---|
| Product scope or acceptance | PRD + ADR + TRACEABILITY (approval first) |
| HTTP request/response/error | API + openapi.json + consumer tests |
| Socket or GPS policy | REALTIME + socket-events/gps-policy JSON + tests |
| State / actors | STATE_MACHINE + state-machine JSON + PRD/DB/SECURITY/TESTING if affected |
| Schema/index/transaction | DATABASE + ARCHITECTURE + ADR + migration/test docs |
| UX/screens | DESIGN + TESTING |
| Dependencies/env/scripts | SETUP + INTEGRATIONS + DEPLOYMENT + env examples |
| Any verified task | PROGRESS + CHANGELOG + TRACEABILITY + PR record |

Maintain docs in same commit/PR, not after release. Never replace accurate planned vs implemented distinction. Contract changes must update version/changelog; breaking changes require approved migration/ADR. Every session append template record, include tests not run. No fabricated coverage, latency or deployment. Human retains decision ownership; agent must not silently auto-update docs to rationalize broken implementation.
