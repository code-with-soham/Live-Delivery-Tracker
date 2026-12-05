# Product design, UX flows and frontend specifications

**Baseline:** 0.2.0 | Approved specification | Application implementation pending


## Visual system
Proposed name Live Delivery Tracker; desktop sidebar + mobile top navigation; light neutral background, navy text, teal live accent, amber stale, red errors, green completed. Status always text plus icon, never color alone. Consistent 8px spacing scale, 12px card radius, 44px touch target, keyboard focus ring, semantic headings/forms, aria-live polite for connection/status (not every GPS tick), contrast target WCAG AA. Use Tailwind tokens and Leaflet CSS; no purchased assets. Responsive at 360px and 1280px; map min-height 320px mobile / 440px desktop, accessible text distance/status as alternative. Avoid heavy animation; respect reduced motion.

| Route | Screen / role | Required UI states |
|---|---|---|
| /, /login, /register | Landing and login; hide registration in private demo and show registration closed on direct navigation; role select customer/partner in isolated dev/test | loading, invalid login, duplicate, expired, no admin option |
| /customer | Own order summary/history | empty/loading/error, filters, pagination |
| /customer/orders/new | pickup/drop pins + address text and optional notes | validation, selected pins, submit pending, idempotent retry |
| /customer/orders/:id | details/status/live map/history | pending, assigned waiting, live, stale, disconnected, permission denied, terminal/replay |
| /partner | Availability, consent, offer, job status | offline, permission denied, weak fix, online eligible, reserved, active, expiry |
| /partner/orders/:id | active delivery | accept/reject, valid next buttons, confirm delivery/fail, GPS and connection indicator |
| /partner/history | own ended assignments with outcome filter | filter, empty, loading, forbidden |
| /admin | operational counts and orders | counts by state, pagination, error |
| /admin/orders/:id | detail, nearby dispatch, selected live map | radius 5km, empty candidates, manual/nearest, conflict refresh, unassign/fail reason |
| /admin/partners, /admin/users | operational safe list | online/fresh/busy indicators; no precise idle coords except nearby results |
| /notifications | own alerts | unread filter, mark read, dedupe, empty |

Customer journey: login -> create -> pending -> assignment notification -> waiting for partner to accept -> active map -> completion -> historic trail (clearly labelled past). Partner journey: login -> consent -> permission -> online -> offer -> accept -> foreground GPS -> picked up -> transit -> arriving or delivered -> idle consent indicator or offline. Admin: select PENDING -> search -> choose nearest/manual -> conflict/no-candidate handling -> monitor -> pre-pickup unassign or fail recovery.

Map: fixed mounted MapContainer; marker state changes, no key on coordinate; stable icons, pickup/drop colors and labels; fit bounds once on initial points, manual pan disables follow, toggle re-enables; active target straight-line distance, last update ticker, accuracy label, breadcrumb polyline not road route. Never present historical trail as live. Stale keeps last known marker dimmed with age; terminal clears live marker immediately and offers separate history view. Tile failure retains status/coordinates/distance UI, retry without aggressive tile scraping. On role change/logout clear previous cached data and listeners.

Data flow: AuthContext (session token), SocketContext (one per session), API wrapper (bearer + request id), `useGeolocationTracker` (watch cleanup and fresh sample gate), `useDeliveryTracking` (version/seq reducer), `StatusStepper`, `ConnectionBadge`, `StaleWarning`, `LiveMap`, `NotificationBell`, error boundaries. Server authoritative state; buttons disabled while mutation pending, stale version triggers reload; never optimistic fake assignment or status. Form draft retained on recoverable errors, no secret storage. Acceptance in TESTING.
