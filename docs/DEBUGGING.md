# Debugging and incident playbook

**Contract versions** · REST v0.3.0 · State, GPS and socket catalogs v0.2.0


Method: reproduce with synthetic fixture, record exact command/error/version and correlation ID, isolate layer (UI/HTTP/socket/service/DB/vendor), inspect minimal logs without tokens/GPS, create failing test, fix smallest issue, rerun, update progress/changelog and regression case. Avoid deleting DB or broad refactors to make error disappear.

| Symptom | Check sequence | Safe action |
|---|---|---|
| Mongo connection fails | URI redacted, network, primary/replica status, user roles | fix host/credential config, readiness false; no fallback to standalone |
| Nearby query empty | 2dsphere index, GeoJSON order, actual radius in metres, freshness/accuracy/online/available | inspect synthetic fixture and explain; don't relax eligibility to mask bug |
| Duplicate assignment/orphan | transaction boundaries, conditional predicates, unique indexes, error retry | disable dispatch until fixed; invariant report; controlled repair only on approval |
| 401/403 | token exp/issuer/aud, DB role/isActive, partner profile userId vs _id | re-login, correct ownership fixture; never bypass checks |
| Socket 400/connect_error | origin/URL, same HTTP listener, version/proxy/path, auth | fix exact origin and token; inspect Network WS/polling |
| Marker frozen | active state, epoch, ack/error, receipt age, room join, seq, watcher permission | resync REST; keep stale label; no fake GPS |
| Map blank | Leaflet CSS, height, tile response/CSP, icons | preserve text info; use permitted tile provider |
| GPS rejected | rate floor across transports, sample skew, accuracy, speed | simulator interpolation and fresh fix; no production bypass |
| Terminal marker remains | commit -> status -> eviction, version reducer, reconciliation poll | add T25 regression, clear marker on state |
| DB unavailable | readiness, driver timeout, redacted status | fail closed 503; reconnect and durable resync |
| Cloud cold start | provider sleep/status, health, origin, logs | bounded retry/waking banner; local fallback |

Incident handling: if cross-order leak or inconsistent reservation, stop demo/disable affected endpoint, preserve redacted evidence, rotate exposed secrets, fix and test, document root cause and recovery. Do not restore real personal trails to public demos. Postmortem: impact, timeline, root cause, contributing factors, fix, prevention, tests, owner. No fabricated results.

If startup exits 1, check the reported configuration field names, the loopback port, and `npm run db:verify`. If /health is 200 and /ready is 503, verify database availability and allow the 500 ms readiness cache to refresh. For a request error, use its X-Request-Id to find the structured HTTP record. An aborted response has a null completion status. Share the request ID and error code when reporting an incident.

For private registration, 403 REGISTRATION_CLOSED is expected. A generic login 401 can indicate wrong credentials, a missing account or a disabled account. Use the request ID and controlled local account inspection. For /auth/me, check header format, issuer/audience, time and current account activation privately. Keep JWTs, signing material, request bodies and password hashes out of support logs.

For a protected request, use the request ID and securityEvent. Missing credentials give 401 AUTH_REQUIRED. Revoked, expired or pre-migration tokens give 401 INVALID_TOKEN. A changed role can yield 403 FORBIDDEN and a foreign resource can yield 404 NOT_FOUND. Check db:verify and readiness on a 503. A full auth window, full counter map or busy bcrypt slots can yield 429. Wait for Retry-After. Keep credentials, tokens, emails, GPS, DB URIs and request bodies out of diagnostics. [Day 7 cases](DAY_07_REVIEW.md)

For 409 IDEMPOTENCY_CONFLICT, check whether an address, pin or optional notes changed between submissions. Omitted notes differ from an explicit empty string. For 409 VERSION_CONFLICT, refetch the order. A 404 for detail or cancellation is deliberately indistinguishable for a missing and a foreign order. Diagnose with request IDs and fixed error codes. Keep keys, addresses, GPS, tokens and request hashes out of logs. [Day 8 failure cases](DAY_08_REVIEW.md)

## Partner GPS diagnostics

Check the response code and request ID without capturing a body or bearer. For INVALID_TIMESTAMP check epoch milliseconds and clock skew. STALE_SAMPLE means the sample did not advance the device baseline. RATE_LIMITED can reflect the shared attempt window, HTTP limits or the durable receipt floor. For FORBIDDEN confirm partner role, online state and consent. PARTNER_BUSY requires the reservation workflow. Do not clear activeOrderId manually. For an apparently available but ineligible partner check receipt age, accuracy and consent using synthetic fixtures. [Reproduce with the isolated suite](SETUP.md#day-9-partner-smoke-test).

## Lifecycle diagnostics

Use request ID and sanitized error code. For 404 verify ownership with synthetic accounts. For 409 compare the last read version and the allowed source/actor row in the [matrix](DAY_10_REVIEW.md#transition-matrix). For a missing update, inspect order version, statusHistory length and notification count together in isolated fixtures. One injected duplicate notification deliberately produces 500 and rolls back the order. For mismatched dashboard totals check whether a global count was compared with a filtered page.
