# Progress

Status of the rules in `CLAUDE.md`. Update this in the same commit as the work.
Last audit: 2026-12-23.

`[x]` done · `[~]` partly · `[ ]` not started. Nothing has been tested on a real phone, or against a real Supabase or RevenueCat project.

## Already built (before the rules)

- [x] Expo app (Discover, Nearby, Saved, Alerts, offer, voice/text assistant, settings) and Hono API
- [x] Web search and Instagram/Facebook post parsing with Gemini or Claude
- [x] Postgres + PostGIS and JSON file storage, tested with the same repository tests
- [x] "Still on?" votes, reporting and auto-hide, moderation endpoints
- [x] Bank card offers, WhatsApp bot and alerts, share cards
- [x] Sinhala and Tamil (needs native review)
- [x] Shop dashboard (web only): views, saves, direction taps
- [x] EC2 deployment (nginx, API replicas, worker, backups), CI

## Release audit

### 1. Store compliance

| Rule | Result | Notes |
|---|---|---|
| 1.1 Native UI only | PASS | No web views |
| 1.1 No mock deals in production | PASS | Sample deals only outside production, or with `ALLOW_DEMO_DATA=true` |
| 1.1 No dead ends / broken links | PASS | The placeholder address is gone; a store build stops unless `EXPO_PUBLIC_API_URL` is a real HTTPS server (needs your domain) |
| 1.1 Offline / error states | PASS | Empty and retry states, app-wide error boundary |
| 1.1 Switch Area / City | PASS | Header selector; starts at Colombo 03 (area centres are approximate) |
| 1.2 Just-in-time permissions | PASS | Location on "Near me"; mic on voice; notifications once something is watched or saved |
| 1.2 Manual browsing | PASS | Area list |
| 1.2 Permission strings, no background location | PASS | Checked with `expo config --type introspect`; unused Face ID, motion and storage permissions removed |
| 1.3 Guest-first, no anonymous sign-in | PASS | |
| 1.3 Sign in with Apple | PASS | Shown first, same size as the others. Check on a device |
| 1.3 `DELETE /api/account` + Supabase user | PASS | Tested with a stand-in for Supabase |
| 1.4 IAP only, no external payment links | PASS | |
| 1.4 Paywall disclosures and restore | **FAIL** until set up | Screen is built; prices and periods come from the store, so it needs the RevenueCat products and a sandbox purchase |
| 1.4 Shop dashboard kept out of the app | PASS | |
| 1.5 Confirm / report a deal | PASS | Deal screen, and a "…" button on every card |
| 1.5 AI label | PASS | Deal screen, with source link and time found |
| 1.5 WhatsApp fallback | PASS | App, then wa.me, then share sheet |

### 2. Backend

| Rule | Result | Notes |
|---|---|---|
| 2.1 Hono conventions | PASS | `createMiddleware`, `HTTPException` |
| 2.1 No state in API memory | PASS | Rate limits, quotas, WhatsApp de-duplication and jobs are in the database. What is left in memory is only caches |
| 2.1 Scraping only in the worker | PASS | With AI on, the API queues searches (tested). Demo data is still made inline |
| 2.2 Both storage adapters | PASS | |
| 2.2 Currency and bank ids | PASS | Prices are `currencyCode` (`currency_code` in the rules), falling back to LKR; `cardIds` |
| 2.3 Local JWT check, `requireAuth` / `optionalAuth`, dev bypass | PASS | |
| 2.3 Secrets stay on the server | PASS | |
| 2.3 Limits enforced on the server | PASS | A guest's saved deals live only on the phone, so that one limit is enforced there until they sign in |

## Also done

- [x] Flash-deal alerts an hour early for Pro (on the paywall)
- [x] Push alerts in Sinhala and Tamil; shared-link views counted on the shop dashboard
- [x] `/delete-account` web page for Google Play; store listing, review notes and privacy answers in `docs/store-listing.md`
- [x] Android `launchMode` `singleTop`; iOS export-encryption answer set
- [x] Fixes from an independent review of sign-in and billing: saved deals could be lost on a first sign-in, a restore after account deletion lost Pro, an offline launch signed people out, and seven smaller ones
- [x] Error messages people see are in Sinhala and Tamil (translated in the app)
- [x] One network can start at most 60 new area searches an hour; repeats are free
- The sign-in prompt for guests was already on the Saved tab

## Not built

- [ ] Reading WhatsApp voice notes and photos (optional; adds AI cost and needs a real WhatsApp number to test)
- [ ] A cap on areas the hourly sweep searches: a script registering many fake phones could still add AI cost there

## Check on devices

- [ ] Apple, Google and email sign-in; delete account
- [ ] Sandbox purchase, restore, and that the webhook unlocks Pro
- [ ] The "…" feedback sheet on iPhone and Android (checked in the web preview only)
- [ ] A push alert in each language; a flash deal reaching a Pro and a Basic phone
- [ ] Apple may object to needing an account before buying (guideline 5.1.1). The rules ask for it; if rejected, allow guest purchase

## Needs you

- Supabase project: URL, anon key, service role key, JWT secret; Apple, Google and email code set up (steps in `README.md`)
- RevenueCat project and keys; monthly and annual Pro products in App Store Connect and Play Console, at the prices in `README.md`
- Domain name, AI key, Apple and Google developer accounts, a real iPhone and Android phone
- Native Sinhala and Tamil readers (new sign-in and paywall wording included)
