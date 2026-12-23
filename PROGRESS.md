# Progress

Status of the rules in `CLAUDE.md`. Update this in the same commit as the work.
Last audit: 2026-12-23.

`[x]` done · `[~]` partly · `[ ]` not started. Nothing has been tested on a real phone yet.

## Already built (before the rules)

- [x] Expo app (Discover, Nearby, Saved, Alerts, offer, voice/text assistant, settings) and Hono API
- [x] Web search and Instagram/Facebook post parsing with Gemini or Claude
- [x] Postgres + PostGIS and JSON file storage, tested with the same repository tests
- [x] Apple and Google sign-in, sync, account deletion (own sessions, to be replaced by Supabase)
- [x] "Still on?" votes, reporting and auto-hide, moderation endpoints
- [x] Bank card offers, WhatsApp bot and alerts, share cards
- [x] Sinhala and Tamil (needs native review)
- [x] Shop dashboard (web only): views, saves, direction taps
- [x] EC2 deployment (nginx, API replicas, worker, backups), CI

## 1. Store compliance

| Rule | Status | Notes |
|---|---|---|
| 1.1 Native UI only | [x] | No web views |
| 1.1 No mock deals in production | [x] | Sample deals only outside production, or with `ALLOW_DEMO_DATA=true` |
| 1.1 No dead ends | [~] | `app/eas.json` still has `api.example.com`; set the real domain |
| 1.1 Offline / error states | [x] | Empty and retry states, app-wide error boundary |
| 1.1 Switch Area / City | [x] | Header selector; starts at Colombo 03 (area centres are approximate) |
| 1.2 Just-in-time permissions | [x] | Location on "Near me" / "Use my location"; mic on voice; notifications once something is watched or saved |
| 1.2 Manual browsing | [x] | Area list |
| 1.2 Permission strings, no background location | [x] | Checked with `expo config --type introspect` |
| 1.3 Guest-first, no anonymous sign-in | [x] | |
| 1.3 Sign in with Apple | [x] | Needs checking on a device |
| 1.3 `DELETE /api/account` + Supabase user | [ ] | Today `DELETE /v1/me`; comes with Supabase |
| 1.3 Login prompt when saving / watching | [ ] | Comes with Supabase and Pro limits |
| 1.4 RevenueCat, paywall, restore, disclosures | [ ] | |
| 1.4 Shop dashboard kept out of the app | [x] | |
| 1.5 Confirm / report a deal | [x] | On the deal screen, which every card opens |
| 1.5 AI label | [x] | Deal screen, with source link and time found |
| 1.5 WhatsApp fallback | [x] | App, then wa.me, then share sheet |

## 2. Backend

| Rule | Status | Notes |
|---|---|---|
| 2.1 Hono conventions (`createMiddleware`, `HTTPException`) | [ ] | |
| 2.1 No state in API memory | [ ] | Rate limits, WhatsApp de-duplication and queue, social OAuth state, search de-duplication |
| 2.1 Scraping only in the worker | [ ] | Feed, assistant, watchlist update and WhatsApp can still search inside a request |
| 2.2 Both storage adapters | [x] | Keep for tiers and quotas |
| 2.2 `currency_code` naming | [ ] | Field is `currency`, default is the local currency |
| 2.2 Normalised bank ids | [x] | `cardIds` |
| 2.3 Supabase JWT, `requireAuth` / `optionalAuth`, dev bypass | [ ] | |
| 2.3 Secrets stay on the server | [x] | |
| 2.3 Pro limits enforced on the server | [ ] | 5 AI/voice searches a day, 5 saved deals, 1 shop watch |

## Next, in order

1. Supabase Auth (Google, Apple, email code), `requireAuth` / `optionalAuth`, `DELETE /api/account`
2. Basic / Pro limits, RevenueCat, paywall
3. Stateless API: shared rate limits and a job queue so only the worker searches
4. `currency_code`, Hono idioms, then the full PASS / FAIL release audit

## Needs you

- Supabase project: URL, anon key, service role key, JWT secret; Google and Apple providers and email code turned on
- RevenueCat project and keys; Pro products (monthly, annual) and prices in App Store Connect and Play Console
- Domain name, AI key, Apple and Google developer accounts, a real iPhone and Android phone
- Native Sinhala and Tamil readers
