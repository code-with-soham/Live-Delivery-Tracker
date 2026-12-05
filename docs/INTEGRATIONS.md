# Integration contracts and external dependencies

**Baseline:** 0.1.0 · 2026-12-02 · Proposed, not implemented


| System | Usage | Failure fallback / rules |
|---|---|---|
| Browser Geolocation | explicit foreground consent, watchPosition, secure origin | denied/unavailable/timeout UI; no fabricated fixes; stale warning, no background guarantee |
| MongoDB | durable state, GeoJSON, replica set transactions, TTL | 503 fail closed; local replica set fallback; verify indexes/readiness |
| Socket.IO | room-based status/GPS, notification hint | reconnect REST reconciliation; no guaranteed delivery; no raw WebSocket compatibility |
| Leaflet/React Leaflet | client map, marker, breadcrumbs | text/status remain when tiles unavailable; stable map instance |
| OSM raster tiles | light dev/demo via HTTPS | visible linked attribution, honor caching/referrer and tile policy, no prefetch/scraping/offline bulk use; alternative compliant provider if traffic exceeds policy |
| Vercel/Render/Atlas | proposed cloud demo | verify current free plan, sleep, quota, websocket support and terms at deployment; local demo mandatory |
| GitHub | repo/PRs/CI | git local review if no access; human approves writes/merges |

References: https://socket.io/docs/v4/delivery-guarantees/ ; https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/watchPosition ; https://www.mongodb.com/docs/manual/core/transactions/ ; https://www.mongodb.com/docs/manual/geospatial-queries/ ; https://operations.osmfoundation.org/policies/tiles/ ; https://react-leaflet.js.org/ ; https://expressjs.com/ ; https://vite.dev/ . No routing/geocoding, payment, SMS, push or paid map APIs in baseline. Do not assume provider quotas or terms from source handbook are current.
