# Foundation dependencies

Day 7 uses Node 22.23.5 and npm 11.4.1. The original Day 3 clean-install evidence below used Node 22.20.0 on Windows. PowerShell 7.4+ runs the schema fixtures. The local shell was 7.6.9. Node and npm pins describe the tested environment. Review newer security patches before production use. [Node release schedule](https://nodejs.org/en/about/previous-releases)

Each row uses the publisher's exact npm registry manifest. Strict peer resolution is enabled in .npmrc. The complete installed tree passed `npm ls --all`. Some tools declare optional peers for integrations outside this project.

| Package | Pin | Workspace | Node engine | Declared peers (including optional) | Source |
|---|---|---|---|---|---|
| @eslint/js | 10.0.1 | client, server | ^20.19.0 &#124;&#124; ^22.13.0 &#124;&#124; >=24 | eslint ^10.0.0 | [manifest](https://registry.npmjs.org/%40eslint%2Fjs/10.0.1) |
| @playwright/test | 1.65.2 | client | >=20 | None declared | [manifest](https://registry.npmjs.org/%40playwright%2Ftest/1.65.2) |
| @redocly/cli | 2.87.0 | root | >=22.12.0 &#124;&#124; >=20.19.0 <21.0.0 | None declared | [manifest](https://registry.npmjs.org/%40redocly%2Fcli/2.87.0) |
| @tailwindcss/vite | 4.3.5 | client | Unspecified | vite ^5.2.0 &#124;&#124; ^6 &#124;&#124; ^7 &#124;&#124; ^8 | [manifest](https://registry.npmjs.org/%40tailwindcss%2Fvite/4.3.5) |
| @vitejs/plugin-react | 6.3.1 | client | ^20.19.0 &#124;&#124; >=22.12.0 | vite ^8.0.0<br>oxc-transform-react >=0.152.0 <0.157.0<br>@rolldown/plugin-babel ^0.1.7 &#124;&#124; ^0.2.0 &#124;&#124; ^0.3.0<br>babel-plugin-react-compiler ^1.0.0 | [manifest](https://registry.npmjs.org/%40vitejs%2Fplugin-react/6.3.1) |
| axios | 1.22.0 | client | Unspecified | None declared | [manifest](https://registry.npmjs.org/axios/1.22.0) |
| bcrypt | 6.0.0 | server | >= 18 | None declared | [manifest](https://registry.npmjs.org/bcrypt/6.0.0) |
| concurrently | 10.1.0 | root | >=22 | None declared | [manifest](https://registry.npmjs.org/concurrently/10.1.0) |
| cors | 2.8.6 | server | >= 0.10 | None declared | [manifest](https://registry.npmjs.org/cors/2.8.6) |
| eslint | 10.16.0 | client, server | ^20.19.0 &#124;&#124; ^22.13.0 &#124;&#124; >=24 | jiti * | [manifest](https://registry.npmjs.org/eslint/10.16.0) |
| eslint-plugin-react-hooks | 7.1.1 | client | >=18 | eslint ^3.0.0 &#124;&#124; ^4.0.0 &#124;&#124; ^5.0.0 &#124;&#124; ^6.0.0 &#124;&#124; ^7.0.0 &#124;&#124; ^8.0.0-0 &#124;&#124; ^9.0.0 &#124;&#124; ^10.0.0 | [manifest](https://registry.npmjs.org/eslint-plugin-react-hooks/7.1.1) |
| express | 5.3.0 | server | >= 18 | None declared | [manifest](https://registry.npmjs.org/express/5.3.0) |
| express-rate-limit | 8.7.5 | server | >= 16 | express >= 4.11 | [manifest](https://registry.npmjs.org/express-rate-limit/8.7.5) |
| globals | 16.5.0 | client, server | >=18 | None declared | [manifest](https://registry.npmjs.org/globals/16.5.0) |
| helmet | 8.3.0 | server | >=18.0.0 | None declared | [manifest](https://registry.npmjs.org/helmet/8.3.0) |
| jsonwebtoken | 9.0.3 | server | >=12 | None declared | [manifest](https://registry.npmjs.org/jsonwebtoken/9.0.3) |
| leaflet | 1.9.4 | client | Unspecified | None declared | [manifest](https://registry.npmjs.org/leaflet/1.9.4) |
| mongoose | 9.13.2 | server | >=20.19.0 | None declared | [manifest](https://registry.npmjs.org/mongoose/9.13.2) |
| prettier | 3.10.2 | root, client, server | >=14 | None declared | [manifest](https://registry.npmjs.org/prettier/3.10.2) |
| react | 19.3.1 | client | >=0.10.0 | None declared | [manifest](https://registry.npmjs.org/react/19.3.1) |
| react-dom | 19.3.1 | client | Unspecified | react ^19.3.1 | [manifest](https://registry.npmjs.org/react-dom/19.3.1) |
| react-leaflet | 5.0.0 | client | Unspecified | react ^19.0.0<br>leaflet ^1.9.0<br>react-dom ^19.0.0 | [manifest](https://registry.npmjs.org/react-leaflet/5.0.0) |
| react-router-dom | 7.18.7 | client | >=20.0.0 | react >=18<br>react-dom >=18 | [manifest](https://registry.npmjs.org/react-router-dom/7.18.7) |
| socket.io | 4.8.4 | server | >=10.2.0 | None declared | [manifest](https://registry.npmjs.org/socket.io/4.8.4) |
| supertest | 7.3.2 | server | >=14.18.0 | None declared | [manifest](https://registry.npmjs.org/supertest/7.3.2) |
| tailwindcss | 4.3.5 | client | Unspecified | None declared | [manifest](https://registry.npmjs.org/tailwindcss/4.3.5) |
| vite | 8.4.1 | client, server | ^20.19.0 &#124;&#124; >=22.12.0 | tsx ^4.8.1<br>jiti >=1.21.0<br>less ^4.0.0<br>sass ^1.70.0<br>yaml ^2.4.2<br>stylus >=0.54.8<br>terser ^5.16.0<br>esbuild ^0.27.0 &#124;&#124; ^0.28.0<br>sugarss ^5.0.0<br>@types/node ^20.19.0 &#124;&#124; >=22.12.0<br>sass-embedded ^1.70.0<br>@vitejs/devtools ^0.7.1 &#124;&#124; ^0.8.0 | [manifest](https://registry.npmjs.org/vite/8.4.1) |
| vitest | 4.1.12 | client, server | ^20.0.0 &#124;&#124; ^22.0.0 &#124;&#124; >=24.0.0 | vite ^6.0.0 &#124;&#124; ^7.0.0 &#124;&#124; ^8.0.0<br>jsdom *<br>happy-dom *<br>@vitest/ui 4.1.12<br>@types/node ^20.0.0 &#124;&#124; ^22.0.0 &#124;&#124; >=24.0.0<br>@edge-runtime/vm *<br>@opentelemetry/api ^1.9.0<br>@vitest/coverage-v8 4.1.12<br>@vitest/browser-preview 4.1.12<br>@vitest/coverage-istanbul 4.1.12<br>@vitest/browser-playwright 4.1.12<br>@vitest/browser-webdriverio ^4.1.11 | [manifest](https://registry.npmjs.org/vitest/4.1.12) |
| zod | 4.6.7 | server | Unspecified | None declared | [manifest](https://registry.npmjs.org/zod/4.6.7) |

React DOM and React share a version. The Vite React plugin and Tailwind Vite integration run in the client build. Express 5 serves the scaffold, Supertest checks HTTP, and Vitest runs both suites. ESLint and its Hooks plugin check source. Prettier formats it. Redocly validates the OpenAPI 3.1 specification. Concurrently manages both local development processes.

The original manifests also pinned later-slice packages. Day 4 uses the existing Mongoose pin, authentication and security middleware await D5–7, Socket.IO server awaits D15, map and routing packages await the UI slices, and Playwright awaits browser scenarios. The socket.io-client 4.8.4 candidate pulled a vulnerable ws version through engine.io-client. Defer installation to the first socket integration slice and recheck compatibility with server 4.x there. Audit of the final lockfile reported zero known vulnerabilities. [ws advisory](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)

PowerShell fixtures enforce project-specific examples alongside the Redocly specification rules. [Redocly rules](https://redocly.com/docs/cli/rules/built-in-rules)

Day 4 exercised Mongoose 9.13.2 and its locked MongoDB driver 7.9.1 with Node 22.20.0 against MongoDB 8.0.39. Mongoose lists 9.x compatibility with MongoDB 8.x. The root lockfile is unchanged. The Day 4 npm audit reported zero known vulnerabilities. [Mongoose server compatibility](https://mongoosejs.com/docs/compatibility.html)

Day 5 uses the pinned Express 5.3.0, Helmet 8.3.0, cors 2.8.6, express-rate-limit 8.7.5, Zod 4.6.7 and the existing Mongoose/driver. No dependency or lockfile change was required. The clean install, dependency tree and npm audit passed on Node 22.20.0. The runtime pin predates later 22.x security fixes, including the November 2026 release. A runtime patch upgrade needs maintainer review and regression verification. [Node.js security release](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases/)

## Day 6 runtime

The current pin is Node 22.23.5 LTS, the November 11 security release. npm remains 11.4.1. CI selects Node from .nvmrc. Strict-engine installation, bcrypt 6.0.0 native hashing on Windows x64, jsonwebtoken 9.0.3 and the existing Mongoose 9.13.2 / MongoDB driver 7.9.1 worked on this pin. No direct package versions changed. Both npm audits returned zero known package vulnerabilities. Node's next 22.x security release is scheduled for on or shortly after December 9, 2026. [22.23.5 release](https://nodejs.org/en/blog/release/v22.23.5) · [December announcement](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)

Day 7 uses the pinned runtime and existing packages. Node crypto provides session IDs and ephemeral HMAC keys. express-rate-limit supplies peer IP normalization. Mongoose and the existing driver persist revocation and TTL. The manifest changes add the isolated test:security:db script. The root dependency lock remains unchanged. [Verification](DAY_07_REVIEW.md)
