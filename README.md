# Live Delivery Tracker

Live Delivery Tracker is a MERN delivery-tracking project. The Day 3 foundation includes a React/Vite shell and a local Express listener. The Day 4 database foundation includes five Mongoose models and verified Atlas indexes and transactions. Day 5 adds a validated Express startup path, redacted request logs, and root liveness and readiness probes.

The private-demo backend implements registration, login, current identity and session-specific logout under `/api/v1/auth`. Contract v0.3.0 checks MongoDB for account and revocation state on protected requests. [Day 7 security and G1 evidence](docs/DAY_07_REVIEW.md) · [Private account provisioning](docs/SETUP.md#private-demo-account-provisioning)

Customers can create orders with an idempotency key, list their orders and read their details. An owner or admin can cancel an unreserved PENDING order. A current partner can read their assigned order. G1 was accepted on December 8, 2026. [Day 8 routes and verification](docs/DAY_08_REVIEW.md)

Partners can read their own profile, go online with explicit consent and a current fix, send idle updates and go offline to clear location. Idle updates never enter an order trail. [Day 9 evidence and GPS guide](docs/DAY_09_REVIEW.md) · [Partner API](docs/API.md#partner-rest-operations)

Admins can list orders with global state counts, partners and users. The backend evaluates the nine-state delivery policy. Only unreserved PENDING cancellation can commit a lifecycle transition today. [Day 10 rules and evidence](docs/DAY_10_REVIEW.md) · [Admin API](docs/API.md#admin-list-operations)

## Start here
1. Read [PRD](docs/PRD.md), [source review](docs/SOURCE_REVIEW.md), and [decisions](docs/DECISIONS.md). Baseline 0.2.0 records the approved Day 1 decisions.
2. Read [AGENTS.md](AGENTS.md) before asking an AI coding agent to edit the repository. Use [first session prompt](docs/AI_WORKFLOW.md#first-session-prompt).
3. Follow [setup](docs/SETUP.md), then [30-day plan](docs/IMPLEMENTATION.md). Use the setup guide to run the foundation locally.
4. Review [progress](docs/PROGRESS.md) and [traceability](docs/TRACEABILITY.md) at every pull request.

## Foundation commands

Use Node 22.23.5, npm 11.4.1 and PowerShell 7.4+ from the repository root. The [setup guide](docs/SETUP.md) covers ports and environment files.

| Command | Purpose |
|---|---|
| `npm ci` | Install both workspaces from the root lockfile |
| `npm run dev` | Start the Vite client and loopback Express listener together |
| `npm run dev:client` / `npm run dev:server` | Start one development process |
| `npm run lint` | Check JavaScript in both packages |
| `npm run format` / `npm run format:check` | Write or check formatting for scaffold files |
| `npm run contracts:check` | Validate OpenAPI 3.1 and run the Day 2 examples and inventory checks |
| `npm test` | Run client and server smoke tests plus offline model and configuration tests |
| `npm run test:orders:db` | Exercise order creation, races, privacy, cancellation and rollback through the loopback server on isolated Atlas fixtures |
| `npm run test:security:db` | Verify isolated Atlas ownership, session revocation across processes and expiry cleanup |
| `npm run build` | Build client/dist and syntax-check the server entry files |
| `npm start -w server` | Run the server without watch mode |
| `npm run db:indexes` | Create missing collections and declared indexes on the development replica set, then verify metadata |
| `npm run db:verify` | Read deployment and index metadata |
| `npm run test:db` | Run isolated database, geospatial, uniqueness and transaction checks |
| `npm run test:auth:db` | Exercise authentication against temporary, run-owned Atlas collections |
| `npm run provision -- <role>` | Explicitly provision a private demo account using the secure inputs in SETUP |
| `npm run test:db:ttl` | Observe asynchronous expiration using backdated and fresh synthetic records |

Start the API with `npm start -w server`. With the default port, request `http://127.0.0.1:5000/health` and `http://127.0.0.1:5000/ready`. The [Day 5 review](docs/DAY_05_REVIEW.md) covers responses, shutdown and live verification.

See the [Day 4 database review](docs/DAY_04_REVIEW.md), [dependency matrix](docs/DEPENDENCIES.md) and [Day 3 review](docs/DAY_03_REVIEW.md).

## Documentation map
| Document | Purpose |
|---|---|
| [PRD](docs/PRD.md) | Product scope, requirements, acceptance |
| [DESIGN](docs/DESIGN.md) | UX flows, pages, component design |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | Boundaries, diagrams, concurrency |
| [DATABASE](docs/DATABASE.md) | Collections, indexes, invariants |
| [API](docs/API.md) | REST conventions and endpoint behavior |
| [REALTIME](docs/REALTIME.md) | Socket events, GPS pipeline, reconnect |
| [STATE_MACHINE](docs/STATE_MACHINE.md) | Exact lifecycle and actor permissions |
| [SECURITY](docs/SECURITY.md) | Authentication, authorization, privacy |
| [SETUP](docs/SETUP.md) | Tooling, environment, local workflow |
| [IMPLEMENTATION](docs/IMPLEMENTATION.md) | 30-day roadmap, gates |
| [FEATURE_DEVELOPMENT](docs/FEATURE_DEVELOPMENT.md) | Bounded vertical slices |
| [MCP](docs/MCP.md) | Optional read-only integrations, safety |
| [INTEGRATIONS](docs/INTEGRATIONS.md) | Browser, maps, hosting and vendor constraints |
| [TESTING](docs/TESTING.md) | Test cases and release acceptance |
| [DEBUGGING](docs/DEBUGGING.md) | Failure diagnosis and incident response |
| [DEPLOYMENT](docs/DEPLOYMENT.md) | Cloud/local deployment and rollback |
| [OPERATIONS](docs/OPERATIONS.md) | Performance, monitoring, retention |
| [AI_WORKFLOW](docs/AI_WORKFLOW.md) | Coding agent prompts and sync protocol |
| [TRACEABILITY](docs/TRACEABILITY.md) | Requirements to tasks and tests |
| [DECISIONS](docs/DECISIONS.md) | Baseline decisions and open questions |
| [SOURCE_REVIEW](docs/SOURCE_REVIEW.md) | Handbook gaps and changes |
| [PROGRESS](docs/PROGRESS.md) | Current implementation status |
| [CHANGELOG](CHANGELOG.md) | Documentation and release history |
| [CONTRIBUTING](CONTRIBUTING.md) | Git/PR workflow |
| [OpenAPI](docs/contracts/openapi.json) | Machine-readable REST baseline |
| [Socket contracts](docs/contracts/socket-events.json) | Event names and JSON schemas |
| [State transitions](docs/contracts/state-machine.json) | Machine-readable state rules |
| [GPS policy](docs/contracts/gps-policy.json) | Shared numeric defaults |

## Intended repository layout
```text
live-delivery-tracker/
  AGENTS.md                   # root coding agent instructions
  README.md
  CHANGELOG.md
  CONTRIBUTING.md
  .gitignore
  .github/pull_request_template.md
  docs/
    contracts/                # source-of-truth wire contracts
    adr/                      # durable architectural decisions
    templates/                # task/session/decision records
  server/                     # Express ESM package, src and tests
  client/                     # React/Vite ESM package, src and tests
```

Portfolio release: add verified demo links, screenshots, reproducible commands, test evidence, measured latency, and limitations only after implementation. Never publish real GPS trails or credentials.
