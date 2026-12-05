# Handbook analysis and gap remediation

**Baseline:** 0.1.0 · 2026-12-02 · Proposed, not implemented


Source: supplied **Live Delivery Tracker — Complete MERN Stack Development Handbook**, 50 pages. Screenshot: a separate project's editor showing PRD, DESIGN, ARCHITECTURE, DATABASE, API, AGENTS, README, implementation, setup, feature development, auth/security, MCP, integrations, testing and debugging. Only file names and a partial API example are visible; it is not a complete PRD and is not evidence of Live Delivery Tracker implementation.

| Source section/pages | Strength | Proposed improvement (not a claim about existing code) |
|---|---|---|
| 1, pp.2–4 | Roles, scope, geospatial guardrails | Requirement IDs, measurable targets, clear exclusions |
| 2, pp.4–6 | Seven diagrams, REST/socket separation | Add write serialization, durable version ordering, privacy boundaries |
| 3, pp.7–13 | Five collections, GeoJSON, conditional claim | Require transaction-capable DB; compensation alone can fail on crash; recheck freshness at claim, clear release; partner location nullable initially |
| 4, pp.14–17 | REST table | Explicit admin seed, reject/timeout/reassignment, history/read notifications, idempotency, stable envelopes |
| 5, pp.17–20 | Room auth, GPS validation | Distinguish idle/active; per-partner rather than per-socket limits; expiring sockets, assignment epoch, durable timestamp + revision, no pre-accept GPS |
| 6, pp.20–22 | Leaflet stable map, UX | Distinguish stale/offline/waiting/terminal; accessibility, map provider policy |
| 7, pp.22–23 | Nine states | Resolve actor ambiguity; no post-pickup reassignment; FAILED also terminal; explicit release transaction |
| 8–10, pp.23–27 | Negative cases and simulator | Add race, rollback, multi-tab throttle, join/terminal race, expiry, plausible speed simulator |
| 11, pp.27–28 | Vercel/Render/Atlas local fallback | Free-tier terms unverified; replica set required locally, no standalone DB; deployment readiness |
| 12–15, pp.28–37 | 30 days, AI prompts, Git and layout | Same-change docs updates, evidence-based progress, canonical contracts and PR gates |
| 16–18, pp.37–49 | Scale roadmap, Q&A, acceptance | Explicit single-instance boundary, no invented performance; reject unsafe assumptions |

Specific source inconsistencies resolved: page 17 testing suggests register all roles, but public admin registration must be denied (seed only); p.19 example reads token role without DB recheck and keys throttle by socket; pp.3/22 imply tracking only after acceptance, p.19 permits ASSIGNED room join — retain status-only join; p.27 sample jumps hundreds of metres every 3s, exceeding 55m/s — interpolate waypoint movement; p.28 local standalone URI conflicts with multi-document transactions; p.48 suggests mid-delivery reassignment — defer post-pickup reassignment, with admin fail recovery instead. Source p.4 GPS throttle wording can allow rapid movement bypass; use time floor plus movement or heartbeat. Coordinate swaps can be in-range; named fields prevent accidental swaps but validation cannot detect all. Browser GPS is not proof of physical presence. This documentation intentionally adds these decisions and does not reproduce the source's implementation snippets.

Official technical references (checked for core principles on 2026-12-02): [MongoDB transactions](https://www.mongodb.com/docs/manual/core/transactions/), [Socket.IO delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/), [MDN watchPosition](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/watchPosition), [OSM tile policy](https://operations.osmfoundation.org/policies/tiles/). Other vendor setup/quotas must be rechecked when implementation begins.
