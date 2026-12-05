# Day 3 foundation review · 2026-12-04

**Verified locally.** NFR-07 foundation. G1 remains in progress. The approved contracts remain at v0.2.0.

## Recovery and files

The original Day 3 brief came from the interrupted chat attachment. The initial tree had two private ESM packages, exact direct pins, two lockfiles, a Vite/Tailwind shell, an Express loopback listener, two smoke tests, package ESLint configs and environment templates. The existing package CI and setup guide assumed separate installs. Git metadata, root scripts, full OpenAPI lint, the version matrix and the Day 3 review were missing. Day 2 evidence lives in PROGRESS Session 002. A standalone DAY_02_REVIEW.md was absent.

| Area | Changes |
|---|---|
| Root | Initialized Git on main. Added package.json, package-lock.json, .npmrc, .editorconfig, .gitattributes, .prettierrc and .prettierignore. Extended .gitignore. Retained .nvmrc. |
| client and server | Reconciled package.json files, replaced both package-lock.json files with the root lockfile and enabled React Hooks linting in client/eslint.config.js. Reused both src/ and tests/ directories, env examples and the Vite config. |
| CI | Replaced .github/workflows/foundation.yml with .github/workflows/ci.yml. One Ubuntu job installs from the root and runs the local gates with read-only repository access. |
| Documentation | Updated README, AGENTS, CONTRIBUTING, CHANGELOG and docs/{SETUP,ARCHITECTURE,IMPLEMENTATION,TESTING,DECISIONS,DEPLOYMENT,TRACEABILITY,PROGRESS}. Added this review and [DEPENDENCIES](DEPENDENCIES.md). |

## Local acceptance evidence

Commands ran from the root in Windows PowerShell 7.6.9 using npm.cmd. The clean candidate contained the Git-visible source and candidate root lockfile in a fresh temporary directory. It had no inherited node_modules, dist, credentials or Git history.

| Command | Exit | Observed result |
|---|---:|---|
| `node --version`, `npm.cmd --version`, `git --version`, `pwsh --version` | 0 each | v22.20.0, 11.4.1, git version 2.55.0.windows.3, PowerShell 7.6.9 |
| `git init -b main` | 0 | Initialized empty Git repository |
| `npm.cmd ci` | 0 | Installed 395 packages, audited 404. Succeeded in the project and clean candidate. |
| `npm.cmd run contracts:check` | 0 | Redocly spec rules validated OpenAPI 3.1.0. Four JSON files parsed, internal references resolved, 26 unique REST operations, seven socket events, nine states, 17 transition rules and 13/13 examples passed. The SHA-256 hashes of the four JSON contracts and checker matched their pre-edit values. |
| `npm.cmd run lint` | 0 | Both ESLint workspace runs passed with zero warnings allowed |
| `npm.cmd run format`, `npm.cmd run format:check` | 0 each | Formatted scaffold config and verified all matched files in the clean copy |
| `npm.cmd run test` | 0 | Client 1/1 passed (project heading). Server 1/1 passed (unmapped route returns 404 and omits X-Powered-By). |
| `npm.cmd run build` | 0 | Vite transformed 14 modules and emitted HTML, CSS and JS. Node syntax checks passed for app.js and server.js. |
| `npm.cmd ls --depth=0`, `npm.cmd ls --all` | 0 each | Direct package tree and complete resolved dependency tree passed |
| `npm.cmd audit` | 0 | Found 0 vulnerabilities in the final dependency graph |
| `npm.cmd run dev` | Stopped manually | Vite and Express started together. HTTP GET / on localhost:5173 returned 200. GET /unmapped-foundation-route on 127.0.0.1:5000 returned 404. Ctrl+C ended the long-running smoke with exit 1. |
| `git check-ignore client/.env server/.env.local node_modules/pkg client/dist/index.html server/build/output server/coverage/report playwright-report/index.html test-results/run tmp/run data/db/test *.log` | 0 | All sample paths matched ignore rules |
| `git ls-files --others --exclude-standard -- '*/.env.example'` | 0 | Both package templates appeared as trackable |
| `git status --short --branch`, `git remote -v`, `git diff --check` | 0 each | Unborn main with untracked candidate files, empty remote list, empty diff. The diff command covers tracked files only. |

All 16 Day 3 checklist items have local evidence: runtime pins, Git, package boundaries, root lockfile, fresh install, client build, server smoke, ESLint, Prettier, smoke assertions, OpenAPI lint, contract examples, secret ignore rules, CI configuration, documentation sync and this review.

## Failures and limits

- The inherited npm 11.21.3 failed to create Windows workspace links with EPERM in the project and in isolation. npm 11.4.1 successfully generated the revised lock and installed it. A temporary CLI wrapper with an incorrect path also failed during diagnosis.
- The first audit returned exit 1 with three high-severity package entries for one ws advisory through engine.io-client and socket.io-client. Deferred the unused socket client to its integration slice. Final audit exited 0. [Advisory](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)
- Hosted CI awaits an approved commit and push. The workflow uses the official checkout and setup-node actions. [Checkout](https://github.com/actions/checkout) and [setup-node](https://github.com/actions/setup-node)
- Docker and Compose version probes failed because the docker command was unavailable. Day 4 will need Docker with Compose v2 or an approved isolated replica-set target. DB, auth, socket, race and E2E tests belong to later milestones. T01–T36 remain planned.

## How the pieces fit

One npm workspace command installs both packages while each keeps its own entry point and dependencies. The root lockfile records exact transitive versions and integrity hashes. Use npm install when intentionally changing that graph. CI uses npm ci to reproduce it and fail if the manifests disagree. Pinning Node puts Vite, ESLint and the server on the same tested runtime.

ESLint catches code problems such as undefined variables and misplaced Hooks. Prettier checks how those files are laid out. On a push or pull request GitHub Actions checks out the candidate, selects Node, installs the locked packages and runs each gate. A failing command stops the job.

OpenAPI lint catches malformed operations, schemas and references before clients build against them. The project checker adds examples such as rejecting GPS from a pre-acceptance snapshot. Vite exposes client environment values in browser code, so the JWT signing secret belongs only on the server.

For Day 4, the future order reservation must update an order and its assigned partner together. A replica set supports the multi-document transaction that commits or rolls back those writes together. The next bounded task is a local rs0 transaction and index smoke check. [MongoDB transactions](https://www.mongodb.com/docs/manual/core/transactions/)

## Suggested Git commands after maintainer approval

```sh
git switch -c chore/day-3-foundation
git add -- .
git diff --cached --check
git diff --cached --stat
git commit -m "chore: scaffold reproducible MERN foundation and CI tooling"
```

The first commit would include the existing documentation baseline because this repository began with an empty history.
