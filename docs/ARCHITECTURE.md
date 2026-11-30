# ACC Automation Platform â€” Architecture (Milestone 1)

Amazon Creator Connections automation platform for a single seller account and their authorised team.
Milestone 1 covers: authentication, dashboard, creators, message triage + reply approval, template
knowledge base, sample requests, sample ordering, Amazon connection management, background
automation and audit logging.

> **Scope guard:** no sales analytics, no creator performance reporting, no production deployment or
> handover documentation. Those belong to Milestone 2.

---

## 1. Repository analysis

| Item | Finding |
| --- | --- |
| Location | `D:\Project\acc-automation-platform` |
| State | Empty directory, no `package.json`, no `.git`, no existing code or dependencies |
| Node | v24.19.0 (npm 11.17.0) |
| MongoDB | Not installed locally, no Windows service, no `mongod` on `PATH` |
| Git | v2.54.0 available, repository not yet initialised |

Because the repository is empty there is nothing to preserve. The stack below is therefore the
green-field baseline for Milestone 1, chosen to match the MERN brief and to stay familiar for
hand-over: React + Vite + Tailwind on the front end, Express + Mongoose on the back end, with a
strict module boundary between UI, API, domain services and the Amazon integration adapters.

Local MongoDB is not available, so the server can boot in **development fallback mode** using an
in-memory MongoDB instance. This keeps the demo one-command runnable without weakening the production
path: if `MONGODB_URI` is set it is always used, and it is mandatory when `NODE_ENV=production`.

---

## 2. System shape

```
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”        â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚  React SPA (Vite, Tailwind)  â”‚  REST  â”‚  Express API                                 â”‚
â”‚  /login, /app/*              â”‚ â”€â”€â”€â”€â”€â–º â”‚  /api/auth /api/creators /api/messages ...    â”‚
â”‚  axios (httpOnly cookie)     â”‚        â”‚  auth â†’ validation â†’ controller â†’ service    â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜        â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                                                        â”‚ Mongoose
                                                â”Œâ”€â”€â”€â”€â”€â”€â”€â–¼â”€â”€â”€â”€â”€â”€â”€â”€â”
                                                â”‚    MongoDB     â”‚
                                                â”‚ 10 collections â”‚
                                                â””â”€â”€â”€â”€â”€â”€â”€â–²â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                                                        â”‚
                                    â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
                                    â”‚  Domain services                       â”‚
                                    â”‚  creators Â· messaging Â· templates Â·    â”‚
                                    â”‚  samples Â· orders Â· activity           â”‚
                                    â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                                                        â”‚ adapter interface
                                    â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â–¼â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
                                    â”‚  Amazon integration module             â”‚
                                    â”‚  MockAdapter â”‚ SpApiAdapter â”‚ Browser  â”‚
                                    â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                                                        â”‚
                                    â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â–¼â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
                                    â”‚  Automation worker (scheduler + queue) â”‚
                                    â”‚  poll messages â†’ classify â†’ draft      â”‚
                                    â”‚  â†’ inventory check â†’ order status      â”‚
                                    â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

**Layering rule:** React never talks to Amazon, and never to Mongo. Controllers never contain business
rules. Only domain services may call the Amazon adapter. This keeps the unverified Amazon pieces
replaceable without touching the rest of the application.

---

## 3. Folder structure

```
acc-automation-platform/
â”œâ”€ package.json                 # npm workspaces + dev scripts
â”œâ”€ .env.example                 # every setting the app understands
â”œâ”€ docs/ARCHITECTURE.md         # this document
â”œâ”€ server/
â”‚  â”œâ”€ src/
â”‚  â”‚  â”œâ”€ app.js                 # express app (middleware + routes)
â”‚  â”‚  â”œâ”€ server.js              # bootstrap: db â†’ seed â†’ listen
â”‚  â”‚  â”œâ”€ config/                # env validation, db, logger
â”‚  â”‚  â”œâ”€ domain/                # constants + status enums (single source of truth)
â”‚  â”‚  â”œâ”€ db/
â”‚  â”‚  â”‚  â”œâ”€ models/             # 10 Mongoose models
â”‚  â”‚  â”‚  â””â”€ seed/               # demo dataset (mock-adapter labelled)
â”‚  â”‚  â”œâ”€ middleware/            # auth, roles, validation, CSRF, errors, rate limits
â”‚  â”‚  â”œâ”€ modules/
â”‚  â”‚  â”‚  â”œâ”€ auth/               # login / logout / me
â”‚  â”‚  â”‚  â”œâ”€ overview/           # dashboard aggregates
â”‚  â”‚  â”‚  â”œâ”€ creators/
â”‚  â”‚  â”‚  â”œâ”€ messages/
â”‚  â”‚  â”‚  â”œâ”€ templates/
â”‚  â”‚  â”‚  â”œâ”€ samples/
â”‚  â”‚  â”‚  â”œâ”€ orders/
â”‚  â”‚  â”‚  â”œâ”€ amazon/             # adapters + connection + credential vault
â”‚  â”‚  â”‚  â”œâ”€ automation/         # scheduler, jobs, classifier rules
â”‚  â”‚  â”‚  â””â”€ activity/           # audit trail service
â”‚  â”‚  â”œâ”€ utils/                 # ApiError, asyncHandler, crypto
â”‚  â”‚  â””â”€ routes/                # /api router composition
â”‚  â””â”€ scripts/seed.js
â””â”€ client/
   â”œâ”€ src/
   â”‚  â”œâ”€ components/{layout,ui}/
   â”‚  â”œâ”€ context/AuthContext.jsx
   â”‚  â”œâ”€ lib/api.js, format.js
   â”‚  â”œâ”€ pages/
   â”‚  â””â”€ routes/ProtectedRoute.jsx
   â”œâ”€ tailwind.config.js
   â””â”€ vite.config.js            # /api proxied to :4000 (same-origin cookies)
```

---

## 4. Dependencies

**Server:** `express` (HTTP), `mongoose` (ODM), `zod` (request validation), `jsonwebtoken` +
`bcryptjs` + `cookie-parser` (session), `helmet` + `cors` + `express-rate-limit` (hardening),
`dotenv` (config), `mongodb-memory-server` (dev database fallback), `nodemon` (dev).

**Client:** `react`, `react-dom`, `react-router-dom`, `axios`, `tailwindcss`, `lucide-react` (icons),
`clsx` (class composition), `vite`. No chart library is installed in Milestone 1 â€” the overview uses
counters and tables only, and charts stay out of scope until Milestone 2.

---

## 5. Data model

All collections carry `createdAt` / `updatedAt`. Status values live in `server/src/domain/constants.js`
and are imported by models, services and the UI label map, so a rename cannot drift between layers.

| Collection | Purpose | Key fields & indexes |
| --- | --- | --- |
| **users** | Seller + team members | `email` unique, `passwordHash` (bcrypt, cost 12), `role` = owner/manager/viewer, `status`, `lastLoginAt` |
| **creators** | One row per creator, no duplicates | `marketplace` + `externalId` unique (partial, when identifier exists), text index on name/email/handle, `status`, `lastActivityAt` |
| **conversations** | Thread per creator (1:1 in M1) | `creator` unique, `stage` (new â†’ awaiting_asin â†’ awaiting_address â†’ sample_confirmed â†’ closed), `lastMessageAt`, `unreadCount` |
| **messages** | Inbound messages and their drafts, plus outbound sends | `dedupeKey` unique (creator + external id + body hash), `status` (the 8 triage statuses), `classification`, embedded `draft`, `approval`, `rejection`, `sentAt`, `sendError`; index `{conversation, occurredAt}` |
| **replytemplates** | Knowledge base | `name` unique, `category`, `stage`, `isActive`, `usageCount` |
| **samplerequests** | Creator sample asks | partial unique `{creator, asin}` while `isOpen: true` (blocks duplicate open requests), `status` (12 statuses), `inventory`, `shippingAddress`, approval/rejection audit |
| **sampleorders** | Seller Central order attempts | `sampleRequest` unique (one order per request), `idempotencyKey` unique (blocks double submission), `status`, `orderReference`, `error`, `attempts` |
| **products** | Catalog + inventory cache | `{marketplace, asin}` unique, `sku`, `inventory.available`, `inventory.source`, `lastSyncedAt` |
| **amazonconnections** | Account link + health | `marketplace` unique while `isActive`, encrypted credential blob (`ciphertext`/`iv`/`tag`), `mode`, `status`, `lastSyncAt`, `lastError`, capped `healthChecks` |
| **activitylogs** | Audit trail | `actor{type,userId,name}`, `action`, `entity{type,id}`, `metadata`, index `{entity.type, entity.id, createdAt}`, `{createdAt}` |

**Duplicate protection** is enforced by the database, not by UI checks: message `dedupeKey`, sample
open-request partial index, one order per sample request, order idempotency key.

**Audit trail:** every approval, rejection, send, order execution and automation step writes an
`activitylogs` entry through a single `recordActivity()` service, including the acting user and the
before/after status.

---

## 6. API surface (Milestone 1)

| Group | Endpoints |
| --- | --- |
| Auth | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` |
| Overview | `GET /api/overview` |
| Creators | `GET/POST /api/creators`, `GET/PUT /api/creators/:id`, `GET /api/creators/:id/conversations` |
| Messages | `GET /api/messages`, `GET /api/messages/:id`, `GET /api/conversations/:creatorId`, `POST /api/messages/:id/draft`, `POST /api/messages/:id/approve`, `POST /api/messages/:id/reject`, `POST /api/messages/:id/send` |
| Templates | `GET/POST /api/templates`, `PUT/DELETE /api/templates/:id` |
| Samples | `GET/POST /api/samples`, `GET /api/samples/:id`, `POST /api/samples/:id/approve`, `POST /api/samples/:id/reject`, `POST /api/samples/:id/check-inventory` |
| Orders | `GET /api/sample-orders`, `GET /api/sample-orders/:id`, `POST /api/sample-orders/:id/approve`, `POST /api/sample-orders/:id/execute`, `POST /api/sample-orders/:id/record`, `POST /api/sample-orders/:id/status` |
| Amazon | `GET /api/amazon/status`, `POST /api/amazon/connect`, `POST /api/amazon/disconnect`, `POST /api/amazon/sync`, `GET /api/amazon/products`, `GET /api/amazon/inventory`, `GET /api/amazon/logs` |
| Automation | `GET /api/automation/status`, `POST /api/automation/run` |
| System | `GET /api/health` |

Every mutating endpoint requires an authenticated session and is validated with a zod schema.
Approval and send are separate calls on purpose: a message can be approved by one team member and
sent by another, and both are logged.

**Milestone 1 delivers all groups above.** The background triage pass only prepares drafts; approval
and send remain separate, user-initiated calls.

---

## 7. Amazon integration â€” verified limits and assumptions

This is the highest-risk part of the brief, so the design assumes nothing about Amazon's interfaces.

### 7.1 Creator Connections messaging

- There is **no public SP-API endpoint for Creator Connections messages or campaigns**. Creator
  Connections lives in Seller Central, and Amazon does not document a supported message API.
- Therefore message retrieval and sending are **adapter concerns**, not core concerns. The platform
  ships with a `MockAdapter` (default, clearly labelled in the UI) and a defined interface that a
  verified adapter must implement: `listThreads`, `fetchMessages`, `sendMessage`, `lookupProduct`,
  `getInventory`, `placeSampleOrder`, `healthCheck`.
- A real adapter may be either (a) an approved partner/SP-API capability if Amazon confirms one, or
  (b) an isolated browser-automation service driving a **dedicated Seller Central sub-user** session.
  Both are constrained by the rules in 7.3.

### 7.2 Sample ordering

- SP-API has no "place a Creator Connections sample order" operation. Order placement must go
  through Seller Central's own ordering flow, so it is modelled as a **prepared order + explicit
  seller execution**. If execution cannot be automated safely, the order is created in
  `pending_seller_action` state with a deep link and copyable order payload so the seller can
  complete it manually, and the result is recorded back as an order reference.
- Credentials, cookies and session artefacts are encrypted at rest with AES-256-GCM
  (`CREDENTIAL_ENCRYPTION_KEY`), are never returned by any API, and are excluded from logs.
- Orders are **never** placed in development/test. `AMAZON_ADAPTER=mock` simulates the response and
  marks the order `mock: true` so test data can never be mistaken for a real order.

### 7.3 Non-negotiables

- No CAPTCHA, MFA or security-challenge bypass. If a challenge blocks automation, the connection is
  marked `degraded` and the seller finishes the action manually.
- No scraping of data the account is not entitled to, and no shared/borrowed credentials.
- Every Amazon call is wrapped in timeouts, retries with backoff for transient errors, and error
  classification (`auth`, `throttled`, `validation`, `unavailable`) recorded in the connection log.
- A failed operation can never mark a message as sent or a sample as ordered; state transitions are
  guarded by explicit status checks and audited.

### 7.4 Assumptions

1. The client uses a **sub-user** with only the permissions needed for Creator Connections and order
   creation; the app never stores the primary account password.
2. Real Creator Connections automation requires written confirmation from Amazon (or an approved
   partner integration) before the browser adapter is enabled. Until then the platform runs in mock
   mode and is demonstrated as such.
3. Product/ASIN data and FBA inventory *can* be sourced from SP-API (Catalog Items, FBA Inventory)
   once the client's app is registered; the adapter interface already models this, and the mock
   adapter returns deterministic inventory so the approve-to-order flow can be exercised end to end.
4. One seller account per deployment in Milestone 1 (multi-tenant is out of scope).

### 7.5 SP-API credentials (read-only adapter)

`AMAZON_ADAPTER=spapi` enables `SpApiAmazonAdapter`, which implements `healthCheck`, `lookupProduct`
and `getInventory` only. `fetchMessages`, `sendMessage` and `placeSampleOrder` fail with
`CAPABILITY_NOT_AVAILABLE`, because Creator Connections has no verified SP-API surface.

| Variable | Where it comes from |
| --- | --- |
| `SPAPI_CLIENT_ID` / `SPAPI_CLIENT_SECRET` | Seller Central → Apps & Services → Develop Apps (or Developer Central) → register a private app → LWA credentials |
| `SPAPI_REFRESH_TOKEN` | Authorize the app (OAuth consent); exchange the code at `https://api.amazon.com/auth/o2/token` with `grant_type=authorization_code` |
| `SPAPI_SELLER_ID` | Seller Central → Settings → Account Info → **Merchant Token** |
| `SPAPI_REGION` | `na` (US/CA/MX/BR), `eu` (UK/DE/FR/IT/ES/NL/SE/PL/BE/AE/SA/IN), `fe` (JP/AU/SG) |
| `AMAZON_READ_ONLY` | Keep `true` until the client signs off |
| `AMAZON_LIVE_ORDERS` | Keep `false`; the SP-API adapter always blocks sample ordering |

App roles needed: **Product Listing** (Catalog Items) and **FBA Inventory** or **Inventory and Order
Tracking** (inventory summaries). Credentials are read from the environment, never logged, and can be
persisted as an AES-256-GCM blob in `AmazonConnection.credentials`.

### 7.6 Browser adapter (implemented)

`AMAZON_ADAPTER=browser` + `AMAZON_BROWSER_ENABLED=true` swaps in `BrowserAmazonAdapter`, which drives
the dedicated sub-user's own Seller Central session with Playwright.

| Concern | Implementation |
| --- | --- |
| Sign-in | `npm run amazon:login` opens a headed browser once; the resulting `storageState` is encrypted with `CREDENTIAL_ENCRYPTION_KEY` in `data/browser-state/<MARKETPLACE>.session.enc.json`. Passwords and MFA codes are never persisted. |
| Session refresh | Every page run re-encrypts the refreshed cookies, so Amazon's rolling session survives restarts. A sign-in redirect raises `SESSION_EXPIRED` (401) instead of silently returning empty data. |
| Selectors | `browser/selectors.js` holds ordered candidate lists (data attributes, ARIA roles, then text). A miss captures a screenshot + HTML into `data/browser-debug/` and returns `SELECTOR_MISMATCH`, so the list is fixed from evidence. |
| Concurrency | All page work runs through one serialised queue, so two passes can never type into the same thread. |
| Ingestion | `ingest.service.js` groups fetched messages by thread and upserts creator → conversation → message with a `dedupeKey` of `ext:<externalId>`. Re-syncs are idempotent. |
| Sending | Blocked entirely while `AMAZON_READ_ONLY=true`. When enabled, only an already-approved draft reaches the composer, and the adapter verifies the bubble appeared before reporting success (`SEND_UNVERIFIED` otherwise). |
| Orders | `placeSampleOrder` refuses with `LIVE_ORDERS_DISABLED` unless `AMAZON_LIVE_ORDERS=true`; the safe path is placing the order in Seller Central and recording the reference via `POST /api/sample-orders/:id/record`. |
| Challenges | CAPTCHA / MFA / "verify it's you" pages are never bypassed; the connection is marked degraded and the seller completes the action. |

---

## 8. Security & operations

- Session is a signed JWT in an **httpOnly, SameSite=Lax cookie**; no token in `localStorage`.
- Passwords hashed with bcrypt (cost 12); login is rate limited per IP; identical error for unknown
  email and wrong password.
- All mutating requests are checked against `CLIENT_ORIGIN` (origin/CSRF guard) in addition to the
  cookie's SameSite policy.
- `helmet`, restricted CORS (credentials enabled for the SPA origin only), zod validation on every
  body/query, and a central error handler that never leaks stack traces in production.
- Role checks (`owner`, `manager`, `viewer`) gate approve/send/execute actions; `viewer` is read-only.
- Audit log captures actor, IP, user agent and entity state changes for every sensitive action.
- Secrets only from env; `.env` is git-ignored and `.env.example` documents every key.

---

## 9. Delivery stages (this milestone)

| Stage | Content | Exit check |
| --- | --- | --- |
| 1 | Repository baseline, workspace scaffold, models, auth, design system, app shell, overview wired to API | Login works, overview shows live aggregates, protected routes redirect |
| 2 | Creators, messages, reply drafting + classification, template CRUD, approval/reject/send | Full conversation lifecycle reachable from UI |
| 3 | Sample requests, product + inventory checks, order preparation, approvals, order history | Approve sample â†’ prepared order â†’ executed (mock) with status sync |
| 4 | Amazon adapter interface + mock adapter, connection page, scheduler/queue, activity log UI, error states | Adapter swap without touching services; jobs idempotent |
| 5 | End-to-end pass, seeded demo data, polish, milestone review notes | Acceptance criteria 1â€“16 demonstrable |

Each stage ends with a written summary of files, endpoints, test needs and remaining work.
