# REST API contract and endpoint reference

**REST baseline** v0.3.0. The Day 7 session amendment adds one operation.


Canonical schema: [OpenAPI 3.1 JSON](contracts/openapi.json). Canonical prefix `/api/v1`; `/health` and `/ready` are root routes. Base local http://localhost:5000. JSON request/response, Bearer JWT except public. All IDs 24-hex strings; strict schema, reject unknown properties; all timestamps ISO UTC except incoming GPS timestamp epoch milliseconds. Request ID generated/sanitized server-side. Success `{"ok":true,"data":...}`; error `{"ok":false,"error":{"code":"VALIDATION_ERROR","message":"Invalid input","requestId":"...","details":[{"field":"latitude","message":"Out of range"}]}}`. No stack, credentials, coordinates in logs. Use HTTP status and stable codes, not string matching. Page shape items/page/limit/total; default 20 max100, trails default100 max500. Status and role filters enumerated; deterministic tie-break sort id. Error details only safe field names.

| Method | Path (prefix /api/v1 except health/ready) | Access | Contract / action | Success | Errors |
|---|---|---|---|---:|---|
| POST | /auth/register | public | Private demo returns REGISTRATION_CLOSED. Isolated dev/test allows customer/partner registration. | 201 | 400, 403, 409, 429, 503 |
| POST | /auth/login | public | Login active user, generic invalid credentials. | 200 | 400, 401, 429, 503 |
| POST | /auth/logout | customer, partner, admin | Revoke the presented, unexpired session. Empty body or {}. Repeat returns the same acknowledgement. | 200 | 400, 401, 429, 503 |
| GET | /auth/me | customer, partner, admin | Current identity and own partner profile. | 200 | 400, 401, 403, 429, 503 |
| POST | /orders | customer | Create PENDING own order; idempotency key replay returns original/current order (201); changed payload 409. | 201 | 400, 401, 403, 409, 429, 503 |
| GET | /orders/my | customer | Own orders only. | 200 | 400, 401, 403, 429, 503 |
| GET | /orders/{id} | customer owner, assigned partner, admin | Full order; current assigned partner or prior partner gets only own history summary via separate list. Location null unless active and authorized. | 200 | 400, 401, 403, 404, 429, 503 |
| PATCH | /orders/{id}/cancel | customer owner, admin | Cancel allowed state only; reason required for admin ACCEPTED. | 200 | 400, 401, 403, 404, 409, 429, 503 |
| GET | /orders/{id}/history | customer owner, admin | Order-only accepted samples up to 7 days, ascending by trackingSeq; no idle or future GPS. | 200 | 400, 401, 403, 404, 429, 503 |
| PATCH | /partners/availability | partner | Online requires explicit consent=true and fresh fix; offline only without reserved order, clears GPS. | 200 | 400, 401, 403, 409, 429, 503 |
| POST | /partners/location/idle | partner | Online unreserved partner fresh fix; no trail or emit. | 200 | 400, 401, 403, 409, 429, 503 |
| POST | /partners/location | partner | Active delivery GPS fallback; same service/rate/epoch as socket. | 200 | 400, 401, 403, 404, 409, 429, 503 |
| GET | /partners/orders/active | partner | Own current reserved order or null. | 200 | 400, 401, 403, 429, 503 |
| GET | /partners/orders/history | partner | One row per ended assignment. Optional outcome filter. | 200 | 400, 401, 403, 429, 503 |
| PATCH | /partners/orders/{id}/status | partner | Allowed state-machine status transitions only, reason required for FAILED. | 200 | 400, 401, 403, 404, 409, 429, 503 |
| POST | /partners/orders/{id}/reject | partner | Reject current ASSIGNED offer; acknowledge with orderId and released=true. | 200 | 400, 401, 403, 404, 409, 429, 503 |
| GET | /admin/partners/nearby | admin | Eligible nearest partners sorted; straight-line radius, freshness and consent. | 200 | 400, 401, 403, 429, 503 |
| POST | /admin/orders/{id}/assign | admin | Manual eligible partner or auto nearest from stored pickup; transaction; reject expired/stale/busy; excluded previously rejected. | 200 | 400, 401, 403, 404, 409, 429, 503 |
| POST | /admin/orders/{id}/unassign | admin | Before pickup only; release to PENDING, invalidate epoch; reason required. | 200 | 400, 401, 403, 404, 409, 429, 503 |
| POST | /admin/orders/{id}/fail | admin | Fail after pickup; reason required; operational custody recovery external. | 200 | 400, 401, 403, 404, 409, 429, 503 |
| GET | /admin/orders | admin | All order summaries and aggregate counts per state (global counts, not page counts). | 200 | 400, 401, 403, 429, 503 |
| GET | /admin/partners | admin | Paginated safe partner list, no precise location. | 200 | 400, 401, 403, 429, 503 |
| GET | /admin/users | admin | Safe user list without contact/hash. | 200 | 400, 401, 403, 429, 503 |
| GET | /notifications | customer, partner, admin | Own alerts, newest first. | 200 | 400, 401, 403, 429, 503 |
| PATCH | /notifications/{id}/read | customer, partner, admin | Mark own notification read, idempotent. | 200 | 400, 401, 403, 404, 429, 503 |
| GET | /health | public | Process liveness | 200 | 400, 429, 503 |
| GET | /ready | public | DB, index and transaction readiness | 200 | 400, 429, 503 |

## Error codes
400 VALIDATION_ERROR, INVALID_COORDINATES, POOR_ACCURACY, INVALID_TIMESTAMP, IMPLAUSIBLE_SPEED; 401 AUTH_REQUIRED / INVALID_TOKEN / INVALID_CREDENTIALS; 403 REGISTRATION_CLOSED / FORBIDDEN; 404 NOT_FOUND / NO_AVAILABLE_PARTNER; 409 ASSIGNMENT_LIMIT_REACHED / DUPLICATE_EMAIL / VERSION_CONFLICT / INVALID_TRANSITION / PARTNER_BUSY / OFFER_EXPIRED / INACTIVE_TRACKING / STALE_SAMPLE / IDEMPOTENCY_CONFLICT; 429 RATE_LIMITED (Retry-After where possible); 503 SERVICE_UNAVAILABLE. Invalid JSON 400, oversized body 413 PAYLOAD_TOO_LARGE, unexpected server fault 500 INTERNAL_ERROR (generic). All handlers map these consistently; OpenAPI lists routine response codes; 413/500 added by common middleware and documented here. Health never leaks internals; readiness 503 if DB/index/transaction prerequisites unavailable.

## Example lifecycle requests
`POST /orders` header `Idempotency-Key: demo-order-00000001`, body:
```json
{"pickupAddress":"Demo pickup","dropoffAddress":"Demo dropoff","pickup":{"latitude":22.5726,"longitude":88.3639},"dropoff":{"latitude":22.5784,"longitude":88.3702}}
```
`POST /admin/orders/:id/assign` body `{"expectedVersion":0,"radius":5000}`; `PATCH /partners/orders/:id/status` body `{"expectedVersion":1,"status":"ACCEPTED"}`. `POST /partners/location` body includes orderId, assignmentEpoch, latitude, longitude, accuracy, timestamp, optional speed. See schema for exact wire fields; sample timestamp must be fresh at send time.

Behavior: server derives identity, assignment pickup, state, version, epoch and timestamps; no arbitrary role/status or owner overrides. For create, persist hash of canonical validated payload and unique customer/key; retry same key+payload returns same order (201), different payload 409. Partner signup requires vehicleType, customer must omit; availability online requires consent + fix, offline omits both; strict conditional validations in service/Zod (not all represented by schema). For offer accept, status transition only before expiry. Assignment manual cannot bypass eligibility/radius. All lifecycle calls use version CAS; reject/timeout excludes that partner until order ends; manual retry requires a separately approved policy change. History response filters by server time cutoff and returns only order trail. Current order DTO `latestLocation` null in ASSIGNED, PENDING, terminal or non-entitled projection; no profile's live GPS fallback. Partner history exposes only orderId, assignmentEpoch, assignedAt, endedAt and outcome from that partner’s ended assignment. Filter by outcome; sort by endedAt descending, then orderId and epoch for ties. For an allowed role, missing and foreign order detail, history and owner-scoped cancellation return identical 404 NOT_FOUND. Mark read idempotent. For status/availability failure, refetch and render canonical state; no blind retry mutation. GPS REST and socket share service. Test actual routes against contract on every change.

## Implemented Day 5 HTTP surface

GET /health and GET /ready return `{"ok":true,"data":{"status":"ok"}}` with Cache-Control: no-store on success. A failed readiness dependency returns 503 SERVICE_UNAVAILABLE in the standard error envelope. Every Express response carries X-Request-Id. Operational routes are mounted at the origin root. Unmapped requests receive 404 NOT_FOUND.

Nonempty bodies require application/json and are limited to 20 KiB. Invalid JSON, unsupported content/encoding and validation failures use 400 VALIDATION_ERROR. The baseline has no distinct unsupported-media application code. Trusted duplicate email key metadata maps to 409 DUPLICATE_EMAIL. An unclassified duplicate index failure receives generic 500 INTERNAL_ERROR until its owning service can distinguish the domain conflict. [Complete mapping](DAY_05_REVIEW.md)

## Implemented identity endpoints

Under /api/v1, POST /auth/register returns 201 and POST /auth/login returns 200. Both return data.{token,user,partnerProfile}. GET /auth/me returns 200 with data.{user,partnerProfile}. The standard ok envelope applies. The user DTO contains id, name, role and isActive. The partner DTO contains id, userId, name, vehicleType, isOnline, isAvailable, activeOrderId and lastLocationAt. Other roles receive a null partnerProfile. All auth responses have Cache-Control: no-store.

Closed registration returns 403 REGISTRATION_CLOSED before service lookup. In isolated open mode, unknown fields, admin role and invalid input return 400 VALIDATION_ERROR. A normalized duplicate email returns 409 DUPLICATE_EMAIL. Bad credentials, including inactive accounts at login, return 401 INVALID_CREDENTIALS. Missing bearer authorization returns 401 AUTH_REQUIRED. Invalid tokens and missing/inactive subjects return 401 INVALID_TOKEN. Dependency and global HTTP errors follow the common mapping.

POST /api/v1/auth/logout returns `{"ok":true,"data":{"revoked":true}}` with no-store after a majority write. A replay on /auth/me receives 401 INVALID_TOKEN. Missing authorization receives 401 AUTH_REQUIRED. An expired token, a pre-v0.3.0 token, or a deleted/inactive subject receives 401 INVALID_TOKEN. An unavailable revocation store yields 503 SERVICE_UNAVAILABLE. The existing 404 NOT_FOUND disclosure rule applies to allowed roles on owner-scoped resources. Login and registration share budgets of 10 attempts per 15 minutes for each socket peer and each valid normalized address. A rejected attempt receives 429 RATE_LIMITED and Retry-After in seconds.

## Implemented order operations

Under `/api/v1`, POST `/orders` accepts one Idempotency-Key of 16–80 characters. Send pickupAddress, dropoffAddress, named pickup and dropoff points and optional packageNotes. The customer comes from the verified session. Both first creation and an equivalent retry return 201 with the current Order. Reusing the key with changed content returns 409 IDEMPOTENCY_CONFLICT.

GET `/orders/my` returns OrderSummary items, page, limit and total for the current customer and optional status. Defaults are page 1 and limit 20, maximum limit 100. GET `/orders/{id}` returns Order to the owner, an operational admin or the current reserved partner. Foreign and missing records return the same 404 NOT_FOUND envelope.

PATCH `/orders/{id}/cancel` accepts expectedVersion and an optional 1–300-character reason. The owner or admin can cancel a PENDING order with no reservation. Success returns the committed Order at 200. A stale version returns 409 VERSION_CONFLICT and an illegal state transition returns 409 INVALID_TRANSITION. An otherwise permitted reserved cancellation returns the existing 503 SERVICE_UNAVAILABLE until the release transaction is implemented. [Wire fields, examples of outcomes and limitations](DAY_08_REVIEW.md)

## Partner REST operations

[OpenAPI v0.3.0](contracts/openapi.json) defines the wire shapes. Each operation requires a bearer token, returns no-store and wraps successful data in `{ok:true,data}`.

| Method and path | Operation ID | Request | 200 data |
|---|---|---|---|
| GET /api/v1/auth/me | get_auth_me | No body | User and nullable partnerProfile |
| PATCH /api/v1/partners/availability | patch_partners_availability | Exactly `{isOnline:true,consent:true,fix}` or `{isOnline:false}` | Partner |
| POST /api/v1/partners/location/idle | post_partners_location_idle | Fix as the entire body | GPSAck with ISO receivedAt and null trackingSeq |

User contains id, name, role and isActive. Partner contains id, userId, name, vehicleType, isOnline, isAvailable, nullable activeOrderId and nullable ISO lastLocationAt. Only a partner receives their profile. Other roles get null on their own identity and 403 on partner writes. A missing required profile fails closed with 503. GET never provisions one.

Fix requires numeric latitude, longitude, accuracy (metres) and integer timestamp (epoch ms). Optional speed is null or numeric m/s. Both writes enforce a 4 KiB JSON limit. IDs, assignment fields, availability overrides, server times and extra properties are rejected. See [thresholds and examples](DAY_09_REVIEW.md#time-and-admission).

Bad shape gives 400 VALIDATION_ERROR. Range and plausibility failures use 400 INVALID_COORDINATES, INVALID_TIMESTAMP, POOR_ACCURACY or IMPLAUSIBLE_SPEED. Offline or unconsented idle writes give 403 FORBIDDEN. Reservation, non-increasing sample time and a lost comparison can give 409 PARTNER_BUSY, STALE_SAMPLE or VERSION_CONFLICT respectively. GPS throttling gives 429 RATE_LIMITED with Retry-After in whole seconds rounded up.

## Admin list operations

These [v0.3.0 operations](contracts/openapi.json) require a current active admin bearer. Responses are no-store. Each page contains items, page, limit and total. Default page is 1 and default limit is 20. The limit range is 1–100. Unknown keys, repeated filters, unsafe offsets, custom sorting and MongoDB operators fail with 400 VALIDATION_ERROR. Missing or revoked credentials give 401 and other roles give 403.

| GET path | Operation ID | Optional query parameters | 200 data |
|---|---|---|---|
| /api/v1/admin/orders | get_admin_orders | page, limit, status | orders (OrderSummary page) and stats (all nine global counts, including zeros) |
| /api/v1/admin/partners | get_admin_partners | page, limit | Partner page without location coordinates |
| /api/v1/admin/users | get_admin_users | page, limit, role | User page without email or password hash |

Status must match a catalog state. Role must be customer, partner or admin. Orders sort by createdAt descending then _id descending. Directory lists use descending _id. For a filtered request, orders.total counts matching orders across all pages. stats counts every state independently of the query. Each read has a five-second database deadline. Counts and rows can reflect different instants during concurrent writes.

The authenticated partner's own active and history list operations remain pending. Day 10 did not expose additional mutation routes.
