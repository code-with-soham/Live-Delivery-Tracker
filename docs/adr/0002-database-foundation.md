# ADR 0002 — Day 4 development database and index ownership

Accepted for Day 4 on 2026-12-05 under the maintainer's authorization to use an isolated Atlas database. ADR-002 in the baseline continues to require replica-set transactions. The local single-node replica set remains a future fallback.

The supplied cluster-only URI selects the documented development database `live_delivery`. An explicit database in the URI takes precedence. The database was empty at the initial inspection. Ordinary model binding disables automatic collection and index creation. An operator runs `npm run db:indexes` to add declared indexes, then checks live keys and options with `npm run db:verify`. Conflicts require review. The migration retains existing indexes and guards TTL creation on populated history.

The five schemas implement the existing DATABASE specification and use explicit collection names. Assignment count is derived from lifecycle history. A separate counter could diverge during a release or retry. Test commands own randomly named fixture collections and close their sessions and connections. The release still requires application-level concurrency, authorization and replay tests.
