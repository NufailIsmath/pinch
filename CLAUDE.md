# Pinch — Master Engineering & Store Compliance Rules (`CLAUDE.md`)

You are developing **Pinch**, a local deals discovery platform starting in Sri Lanka (Colombo, Kandy, Galle, Negombo) and designed to scale globally.
- **Mobile App:** React Native (Expo) for iOS and Android.
- **Backend API:** Node.js + TypeScript using **Hono**, running behind Nginx in Docker on AWS EC2 (multiple stateless API replicas + 1 scheduled worker container).
- **Database:** PostgreSQL with **PostGIS** (`ST_DWithin` geospatial queries) in production/Docker, with an automatic **local JSON file storage fallback** when running on a developer laptop without Postgres.
- **Auth & Billing:** **Supabase Auth** (Google, Sign in with Apple, Email OTP) verified via local JWT middleware on Hono; **RevenueCat** (`react-native-purchases`) for Basic (Free) vs. Pro subscriptions.
- **AI Pipeline:** Gemini or Claude (configurable via API key) used for (1) web deal search, (2) parsing shop Instagram/Facebook posts into structured deals (price, expiry, bank card requirement), and (3) natural-language/voice query parsing.

Every file you write or modify MUST adhere to the architectural and store review rules below.

**Progress tracking:** `PROGRESS.md` records what is done and what is left. Read it before starting work and update it in the same commit as the work.

---

## 1. Apple App Store & Google Play Compliance (CRITICAL)

### 1.1 Platform & Native Quality (Apple Guideline 4.2 & 2.1)
- **Native UI only:** Never wrap web pages in `WKWebView` for core deal browsing, maps, search, or saved lists.
- **Zero placeholders or dead ends:** Never ship `Lorem ipsum`, hardcoded mock deals in production builds, broken external URLs, or unimplemented buttons.
- **Graceful offline & API degradation:** Wrap all Hono API calls, AI search endpoints, and maps in error boundaries and clean empty/retry states.
- **Reviewer City Switcher (Guideline 2.1):** Because Apple reviewers test from California, ALWAYS keep a visible **"Switch Area / City"** selector in the header (defaulting to active launch cities like Colombo 01–15) so reviewers outside Sri Lanka never see an empty screen.

### 1.2 Privacy & Hardware Permissions (Apple Guideline 5.1.1 & Google Play Data Safety)
- **Just-in-time prompts only:** NEVER request Location or Microphone/Speech Recognition on app launch. Request Location only when tapping "Near Me" / Map, and Microphone only when tapping Voice Search.
- **Manual browsing fallback:** Users must be able to browse by selecting a city/neighborhood if Location permission is denied.
- **Required `app.json` / `app.config.js` `ios.infoPlist` strings:**
  - `NSLocationWhenInUseUsageDescription`: `"Pinch uses your location to show nearby restaurant, grocery, and store offers on the map."`
  - `NSMicrophoneUsageDescription`: `"Pinch uses the microphone so you can search for nearby deals using your voice."`
  - `NSSpeechRecognitionUsageDescription`: `"Pinch converts your spoken deal requests into search filters."`
- **No background location:** Do NOT add `NSLocationAlwaysAndWhenInUseUsageDescription` unless explicitly building geofenced alerts.

### 1.3 Authentication & Account Deletion (Apple Guideline 4.8 & 5.1.1(v))
- **Guest-first browsing:** Never block app launch with a login wall. Use `optionalAuth` on public deal feeds and only prompt login when saving deals, setting watch alerts, or upgrading to Pro.
- **Do NOT call `signInAnonymously()` on launch:** Keep unauthenticated browsing completely free of Supabase Auth sessions to preserve the 50,000 MAU free tier.
- **Sign in with Apple:** Because Google Sign-In is supported, **Sign in with Apple** (`expo-apple-authentication`) MUST be implemented on iOS with equal visual prominence.
- **In-App Account Deletion (Guideline 5.1.1(v)):** Include a **"Delete Account"** button in Settings/Profile that calls `DELETE /api/account` on Hono to wipe the user's Postgres/JSON data AND delete their Supabase Auth record via `supabase.auth.admin.deleteUser()`.

### 1.4 Subscriptions & Paywall Transparency (Apple Guideline 3.1.1 & 3.1.2)
- **IAP via RevenueCat:** All consumer **Pinch Pro** digital features (unlimited AI/voice searches, "My Bank Cards" filter, unlimited saved deals/watch alerts, early flash-deal alerts) must use Apple IAP / Google Play Billing via `react-native-purchases`. Never link to Stripe, PayHere, or external payment pages inside the iOS consumer app.
- **Mandatory Paywall Disclosures:** Every paywall screen must clearly display: subscription title, duration (monthly/annual), exact localized price (e.g., LKR), auto-renewal terms, a working **"Restore Purchases"** button, and working links to **Terms of Use (EULA)** and **Privacy Policy**.
- **Merchant Web Portal Separation:** Keep the B2B shop analytics dashboard strictly on the web; do not link to merchant billing from inside the iOS app.

### 1.5 User-Generated Input, AI Content & WhatsApp Fallbacks (Apple Guideline 1.2 & 2.1)
- **Deal reporting & crowd trust:** Every deal card must allow shoppers to confirm ("Still active") or report ("Expired / Bad deal"). Auto-hide or downrank deals once they cross the report threshold.
- **AI transparency:** Display a subtle label on AI-parsed social/web deals (*"AI-summarized from public posts—verify terms in store"*) alongside the original source link/timestamp.
- **WhatsApp fallback (iPad reviewer trap):** Always check `Linking.canOpenURL('whatsapp://send...')` before opening WhatsApp. If WhatsApp is not installed, fall back gracefully to `https://wa.me...` or the native OS `Share.share` sheet.

---

## 2. Backend Architecture Rules (Node.js + TypeScript + Hono)

### 2.1 Framework & Stateless Scaling
- **Hono conventions:** Use Hono idioms (`c.req`, `c.json`, `HTTPException`, `createMiddleware`)—never Express patterns.
- **Stateless API containers:** Because Nginx load-balances across multiple Hono server containers on EC2, NEVER store session state, rate-limit counters, or job locks in local container memory—use PostgreSQL (or shared storage).
- **Worker isolation:** Keep all scheduled AI scraping (Gemini/Claude web search & Instagram/Facebook parsing), deal expiry sweeps, and push/WhatsApp alert dispatches strictly inside the **worker** process/container. Never block HTTP API routes with long-running scraping tasks.

### 2.2 Dual Storage Adapter (PostgreSQL + PostGIS / Local JSON Fallback)
- **Mandatory parity:** Every repository method (deals, PostGIS `ST_DWithin` radius search, bank card filters, saved deals, watchlists, user tiers/quotas, deal reports, merchant view/direction analytics) MUST work in **both**:
  1. **PostgreSQL + PostGIS** (when `DATABASE_URL` is configured).
  2. **Local JSON file adapter** (when `DATABASE_URL` is absent on a developer laptop, implementing an in-memory Haversine distance calculation to mirror PostGIS `ST_DWithin`).
- **Currency & Localization:** Store prices as numeric amounts with `currency_code` (default `LKR`) and tag bank-card offers with normalized bank/card identifiers (e.g., `commercial_bank`, `sampath`, `hnb`, `ntb_amex`, `hsbc`, `dfcc`, `seylan`, `ndb`).

### 2.3 Auth & Billing Security on Hono
- **Local JWT verification:** Verify Supabase `Authorization: Bearer <token>` JWTs locally inside Hono middleware (`requireAuth` and `optionalAuth`) without making per-request network calls to Supabase.
- **Local dev bypass:** When `NODE_ENV === 'development'` and `SUPABASE_JWT_SECRET` is unset, allow `X-Dev-User-Id` header in `requireAuth` for offline laptop testing.
- **Secret isolation:** Never expose `SUPABASE_SERVICE_ROLE_KEY`, `REVENUECAT_WEBHOOK_SECRET`, or LLM API keys (`GEMINI_API_KEY` / `ANTHROPIC_API_KEY`) to the Expo client.
- **Server-side Pro enforcement:** Enforce Basic vs. Pro limits (e.g., 5 AI/voice searches/day, 5 saved deals, 1 shop watch) on the Hono backend—never rely solely on client-side UI locks.

---

## 3. Agent Workflow Checklist
Before completing any task, verify:
1. **Backend changes:** Did you implement both the Postgres/PostGIS query AND the local JSON fallback? Is `optionalAuth` vs. `requireAuth` properly applied?
2. **Mobile changes:** Are permissions requested just-in-time? Do WhatsApp shares and Location prompts have fallbacks? Are Paywall/Settings compliant with Apple Guidelines 3.1.2 and 5.1.1(v)?
3. **Pre-Release Audit:** When asked to audit, scan `app.json`, mobile screens, Hono routes, and storage adapters, and output a `[PASS]` / `[FAIL]` report for Sections 1 and 2.
