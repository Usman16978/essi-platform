# ACC Automation Platform â€” Amazon Creator Connections operations

Milestone 1 of the creator-operations platform: dashboard, creator + message triage, reply templates,
sample requests, sample ordering and Amazon connection management.

The architecture, data model and integration limits are documented in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Read that first â€” especially the Amazon integration
section, which explains exactly what is real and what is simulated in this build.

## Stack

- **Frontend:** React 18, Vite, Tailwind CSS, React Router, Axios, lucide-react
- **Backend:** Node.js, Express, Mongoose, zod validation, JWT session cookie
- **Database:** MongoDB (in-memory fallback for local development)
- **Automation:** modular Amazon adapter (mock by default) + scheduled worker

## Quick start

```bash
# 1. install (npm workspaces)
npm install

# 2. configure
copy .env.example .env      # Windows
# cp .env.example .env      # macOS / Linux

# 3. run API + web app together
npm run dev
```

- Web app: http://localhost:5173
- API: http://localhost:4000/api
- Health: http://localhost:4000/api/health

The first boot seeds a demo workspace (mock adapter, clearly labelled). If `MONGODB_URI` is empty the
API starts an in-memory MongoDB â€” convenient for a demo, but data resets on restart. Set a real
MongoDB URI for anything persistent.

### Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Owner | `owner@accautomation.dev` | `ACCAutomation!2026` |
| Manager | `manager@accautomation.dev` | `ACCAutomation!2026` |

Change or remove these before any shared environment. They are created by the seed only, never
hardcoded into authentication logic.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | API (nodemon) + Vite dev server |
| `npm run dev:server` | API only |
| `npm run dev:client` | SPA only |
| `npm run seed` | Seed demo data (skips if users exist) |
| `npm run seed --workspace server -- --reset` | Wipe and reseed |
| `npm run smoke --workspace server` | 62-check API suite against a running API (mutates demo data) |
| `npm run amazon:login` | One-time Seller Central sub-user sign-in for the browser adapter |
| `npm run build` | Production build of the SPA |

## Deploying a preview (Render only)

The whole project deploys as **one Render web service**: the API also serves the built dashboard,
so there is a single URL to share.

1. Push the repository to GitHub.
2. Render → **New → Blueprint** → pick the repo (`render.yaml` is included).
3. After the first deploy, open the service → **Environment** and set:
   - `CLIENT_ORIGIN` = `https://<your-service>.onrender.com`
   - `CREDENTIAL_ENCRYPTION_KEY` = a 32-byte base64 key
     (`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`)
4. Open the service URL — the dashboard loads, `/signup` creates an account, `/login` signs in.

What `render.yaml` sets for the demo:

| Variable | Value | Meaning |
| --- | --- | --- |
| `AMAZON_ADAPTER` | `mock` | demo data, no Amazon calls |
| `ALLOW_IN_MEMORY_DB` | `true` | no external Mongo needed (resets on restart) |
| `SEED_ON_START` | `true` | demo workspace is seeded on boot |
| `ALLOW_SIGNUP` | `true` | anyone with the link can create a dashboard login |

For production: remove `ALLOW_IN_MEMORY_DB`, add `MONGODB_URI`, set `ALLOW_SIGNUP=false` if signup
should be invite-only, and switch `AMAZON_ADAPTER=browser` only on a host with Chrome + a disk.

**Two separate logins, by design**

| Login | What it is | Where |
| --- | --- | --- |
| Dashboard account | Name + email + password for this app | `/signup` creates it, `/login` signs in |
| Amazon account | Seller Central / Ads console sub-user the platform works on | Settings → Amazon account |

Signing up never touches Amazon, and linking Amazon never creates a dashboard user. Sessions are
httpOnly cookies (`SameSite=None; Secure` in production).



## Live connection (browser adapter)

The platform reads the real Creator Connections inbox instead of demo data, using a dedicated
**sub-user** (never the primary account). Everything is done from the dashboard:

1. **Settings → Amazon account**
2. **Option 1** — press **Open browser**. A Chrome window opens on the machine running the API.
   Sign in with the sub-user, wait for Creator Connections to load, then press **Save session**.
   The session is validated against Amazon before it is accepted.
3. **Option 2** — paste cookies exported from a browser that is already signed in, then press
   **Import cookies**.
4. Go to **Amazon → Sync** to pull the inbox.

Advanced/automation use (CI or a headless server) can still call the helpers directly:

```bash
npm run amazon:login                                  # interactive sign-in from a terminal
npm run amazon:session:import -- --file cookies.json  # import a cookie export
npm run amazon:session:show                           # cookie count, domains, expiry
npm run amazon:session:clear                          # revoke immediately
```

What the adapter does and does not do:

- reads new Creator Connections messages and imports them (idempotent, dedupe-protected);
- sends a reply **only** when the seller has already approved that draft, and only when
  `AMAZON_READ_ONLY=false`;
- checks inventory for a requested ASIN;
- never bypasses a CAPTCHA or MFA prompt - the connection is marked degraded and the
  action is handed back to the seller;
- places sample orders **only** when `AMAZON_LIVE_ORDERS=true`. Until then, place the order
  in Seller Central and record its reference with `POST /api/sample-orders/:id/record`.

Session state lives in `data/browser-state/<MARKETPLACE>.session.enc.json`, encrypted with
`CREDENTIAL_ENCRYPTION_KEY`. Delete the file (or run `npm run amazon:login -- --reset`) to
revoke the machine's access.

### Importing an existing session (no OTP needed)

When the account is already signed in elsewhere, export its cookies and import them instead of
running the interactive login:

```bash
npm run amazon:session:import -- --file cookies.json --marketplace US
npm run amazon:session:show        # cookie count, domains, earliest expiry
npm run amazon:session:clear       # revoke immediately when the test is done
```

`cookies.json` can be a Playwright `storageState` file or a plain cookie export from a browser
extension. Cookies are encrypted at rest and are never logged. When Amazon changes a page layout the adapter saves a
screenshot and HTML dump to `data/browser-debug/` and returns `SELECTOR_MISMATCH`, so the
selector list in `server/src/modules/amazon/browser/selectors.js` can be updated from evidence.

## Project layout

```
server/   Express API, Mongoose models, domain services, Amazon adapters, worker
client/   React SPA, design system, dashboard shell, pages
docs/     Architecture and integration notes
```

## Environment

Every setting is documented in `.env.example`. The important ones:

- `MONGODB_URI` â€” required in production, optional (in-memory fallback) in development.
- `JWT_SECRET` â€” required in production, minimum 32 characters.
- `CREDENTIAL_ENCRYPTION_KEY` â€” 32-byte base64 key for the AES-256-GCM credential vault.
- `AMAZON_ADAPTER` â€” `mock` (default), `spapi`, or `browser`.

Secrets are read from the environment only. `.env` is git-ignored.

## Status

**Milestone 1 complete** — including the live Seller Central browser adapter.

| Stage | Delivered |
| --- | --- |
| 1 | Workspace baseline, Mongo models, cookie auth + roles, audit trail, design system, app shell, overview |
| 2 | Creators, conversations, rule-based classification, draft/approve/reject/send workflow, template CRUD |
| 3 | Sample requests, inventory checks, prepared orders, two-step order approval + execution, manual order recording |
| 4 | Amazon adapter interface, mock + SP-API + browser adapters, connection page, catalog/log views, background sync + triage scheduler |
| 5 | Seeded demo workspace, responsive polish, empty/loading/error states, API smoke suite |

### Background automation

`POST /api/automation/run` (owner/manager) and the optional scheduler first sync new Creator
Connections messages (live adapter only), then prepare reply drafts for inbound messages in
`new` / `processing`. The pass is rule-based, bounded to 10 messages, skips messages that
already have drafts, writes an audit entry, and **never approves or sends**. Messages the rules
cannot classify are still drafted from the manual-review template and flagged
`requiresManualReview`.

The scheduler starts only when `AUTOMATION_ENABLED=true`. It accepts a `*/N * * * *` cron expression
(`MESSAGE_POLL_CRON`), runs a first pass after 10 seconds, and then repeats every N minutes. Keep it
disabled for a clean demo dataset.
