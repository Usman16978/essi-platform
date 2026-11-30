# Milestone 1 — completion audit

_Last updated: 22 Nov 2026_

This file records what the Milestone 1 brief asked for, what is implemented, what was still
missing when the archive was reviewed, and what can only be finished once the client's Seller
Central sub-user is available.

---

## 1. Brief (from `docs/ARCHITECTURE.md` §9)

| Stage | Content |
| --- | --- |
| 1 | Repository baseline, models, auth + roles, audit trail, design system, app shell, overview |
| 2 | Creators, conversations, classification, draft / approve / reject / send, template CRUD |
| 3 | Sample requests, inventory checks, prepared orders, two-step approval + execution, order history |
| 4 | Amazon adapter interface + adapters, connection page, catalog/log views, scheduler |
| 5 | Seeded demo, responsive polish, empty/loading/error states, smoke suite |

No sales analytics, no creator performance reporting, no production deployment. Those are
Milestone 2.

---

## 2. What was already working

- Node/Express API with JWT cookie auth, roles (`owner` / `manager` / `viewer`), zod validation,
  rate limits, CSRF-style origin guard, central error handler.
- MongoDB models: users, creators, conversations, messages, reply templates, sample requests,
  sample orders, products, Amazon connections, activity logs — with duplicate protection enforced
  by indexes.
- React dashboard: overview, creators, creator detail, messages triage, templates, samples,
  sample orders, Amazon connection, settings, login.
- Rule-based classifier + background triage that only prepares drafts (never sends).
- Mock adapter with clearly labelled simulated references.
- SP-API read-only adapter (catalog + inventory).
- Smoke suite (`npm run smoke --workspace server`) and demo seed.

---

## 3. What was missing (and is now implemented)

| Gap | Fix |
| --- | --- |
| `AMAZON_ADAPTER=browser` was a hard error — no way to touch the real account | `BrowserAmazonAdapter` (Playwright) with session hydration, serialised page queue, timeouts and debug capture |
| No way to sign the sub-user in once | `npm run amazon:login` stores an AES-256-GCM encrypted `storageState` in `data/browser-state/` |
| Adapter results were counted but never stored (`syncConnection` only logged `messages.length`) | `ingest.service.js` upserts creator → conversation → message with `ext:<externalId>` dedupe keys |
| No thread link stored, so a reply had no destination | `Conversation.threadUrl` + adapter receives it in `sendMessage` |
| Automation pass only drafted from already-stored rows | Pass now syncs Creator Connections first (live adapter), then drafts; sync failures never block drafting |
| Browser sessions die on Amazon UI changes with no evidence | `SELECTOR_MISMATCH` + screenshot/HTML in `data/browser-debug/` |
| Live ordering could be assumed to work | `placeSampleOrder` refuses unless `AMAZON_LIVE_ORDERS=true`; manual path `POST /api/sample-orders/:id/record` + "Record placed order" in the UI |
| Multi-brand accounts (this account has GUSTO, GLING, Pantry Value, SETUP, Comfy Package) | `AMAZON_BRAND_NAME` opens the right brand card before reading the inbox |
| No test coverage for ingestion | `npm run test:ingest --workspace server` (creators, conversations, dedupe on re-sync) |

---

## 4. Still open — needs the live sub-user

These are deliberately not guessed at; each one is finished against the real page with the debug
artifacts the adapter writes.

1. **Inbox selectors** — confirm `THREAD_ROW_SELECTORS` and `THREAD_MESSAGE_SELECTORS` against the
   real Creator Connections inbox; adjust the ordered candidate lists in
   `server/src/modules/amazon/browser/selectors.js`.
2. **Reply delivery** — verify composer + send button, and that the verification step finds the
   sent bubble.
3. **Inventory lookup** — confirm `/inventory` search selectors and which column reports available
   quantity for the client's listings (FBA vs FBM).
4. **Manual order form** — `/orders-v3/create` is opened but the remaining fields are intentionally
   unverified (`ORDER_FLOW_UNVERIFIED`). Finish it field by field, or keep the manual + record path.
5. **Session lifetime** — observe how often Amazon signs the sub-user out and whether
   "Don't require OTP on this browser" keeps the session stable.
6. **2FA** — the seller must either send a code when the session expires, or store the TOTP secret
   on the server so the adapter can sign in on its own.

---

## 5. Milestone 2 (out of scope here)

- Sales analytics per day / month / creator, with charts.
- Multi-account dashboard switching for several brand accounts side by side.
- Production deployment (managed MongoDB, HTTPS, process manager, backups).
- Handover documentation and walkthrough.

---

## 6. Test commands

```bash
npm install
npm run build --workspace client          # SPA compiles
npm run dev:server                        # API on :4000
npm run smoke --workspace server          # API behaviour (needs a running API)
npm run test:ingest --workspace server    # ingestion + dedupe check (self-contained)
npm run amazon:login                      # store the Seller Central sub-user session
```
