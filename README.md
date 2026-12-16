# Pinch 🤏

**Every deal around you. Zero searching.**

Pinch is a mobile app that finds promotions and offers near you on its own: restaurants, groceries, cafés, fashion, tech, pharmacy, fuel and more. It scans store websites, weekly flyers, deal sites and social media (Instagram, Facebook, TikTok, X) in the background. You open the app and the deals are already there.

To ask for something, say it or type it:

> "Hey, I'm looking to buy some groceries, get me places with offers."

---

## Why React Native (Expo) and not two native apps

| | Native (Swift + Kotlin) | Flutter | **React Native + Expo** ✅ |
|---|---|---|---|
| iOS 26 Liquid Glass | Real | Imitated (custom shaders) | **Real**: `expo-glass-effect` wraps the native `UIGlassEffect` |
| Native glass tab bar | Real | Imitated | **Real**: `NativeTabs` from Expo Router |
| Codebases | 2 | 1 | **1** |
| Voice recognition | Native | Plugin | Native Speech framework / Android `SpeechRecognizer` |
| Over-the-air updates | No | No | **Yes** (EAS Update) |

Expo gives you real native Liquid Glass on iOS, a frosted-blur fallback on Android, and one TypeScript codebase that also matches the backend.

## Features

- **Automatic deal hunting.** A background job runs every few hours, sweeps each active area, and checks the web and social media for live offers. The feed fills itself.
- **Voice and natural-language assistant.** Tap the mic and say what you want ("cheap lunch within 1 km", "pizza offers tonight"). Pinch works out the category, keywords, distance, budget and urgency, then shows matching deals.
- **Watchlist with push alerts.** Watch a store, brand or product. When a matching deal appears you get a push notification and an entry in the Alerts tab. Every assistant answer has a one-tap "Alert me about new … deals" button.
- **Favourites with expiry reminders.** Save a deal and you get a reminder the morning before it ends.
- **Smart ranking.** Deals are ranked by size of discount, distance and how soon they end. When you ask for something specific, matching deals come first.
- **Discover feed.** Top picks, Ending soon, Trending on social and Closest to you, plus category chips.
- **Nearby.** Every live deal in your radius, sortable by Closest, Biggest savings or Ending soon.
- **Offer detail.** One-tap promo code copy, directions in Apple or Google Maps, link to the original post, share, "Watch store" and "I used this".
- **Savings tracker.** "I used this" adds up how much Pinch has saved you.
- **Local currency.** Prices follow where you are, not your phone's language: the country from your location sets the currency (LKR in Colombo, GBP in London, EUR in Berlin). Offers that don't state a currency are assumed local, price limits like "under Rs 1500" or "under £8" are understood, and savings are totalled per currency instead of mixed together.
- **Design.** A quiet, three-tone system: ink and canvas (black and white, flipped in dark mode) do almost all the work, and one accent orange is reserved for deals and urgency so savings are what your eye lands on. No emoji: real store photos when a source has them, otherwise the discount itself set as bold type, plus SF Symbols / Material icons. Liquid Glass is used only on floating controls (tab bar, composer, overlay buttons), with springy haptic taps, light and dark mode, and accessibility labels throughout.

## Architecture

```
pinch/
├── app/      Expo (React Native) app: iOS + Android
└── server/   Offer discovery API + background deal hunter (Node, TypeScript, Hono)
```

```
 ┌──────────────┐   feed / ask / watchlist    ┌──────────────────────────────┐
 │  Pinch app   │ ──────────────────────────▶ │  API (Hono)                  │
 │  voice, GPS  │ ◀── offers, alerts, push ── │   intent parser (AI)         │
 └──────────────┘                             │   discovery agent (AI + web  │
                                              │   search: sites, flyers,     │
                                              │   deal sites, social posts)  │
                                              │   area cache (~5 km cells)   │
                                              │   cron hunter → Expo push    │
                                              └──────────────────────────────┘
```

- **Discovery agent** (`server/src/ai/discover.ts`): an AI model with live web search, scoped to the user's area. It checks each offer (it must be current, specific to a store, and have a source URL; nothing is invented) and returns a strictly validated list.
- **Area cache** (`server/src/sources/offers.ts`): users within about 5 km share results. Cached results are served instantly and refreshed in the background when stale.
- **Hunter** (`server/src/jobs/hunter.ts`): on a cron schedule it refreshes every active area, matches each device's watchlist and sends push notifications.
- **AI providers**: Claude (`ANTHROPIC_API_KEY`) or Gemini (`GEMINI_API_KEY`, free tier works). The same three jobs run on either one: understanding requests, live discovery, and reading social posts.
  - **Discovery.** Gemini uses Google Search grounding. Answers that weren't grounded in a search are thrown away, and links the model can't back up are replaced by the page Google returned.
  - **Request limits.** Every Gemini call goes through one queue that stays under `GEMINI_RPM` and waits out 429s. When the free daily quota runs out, Pinch keeps serving cached offers and uses its built-in keyword matcher until the quota resets.
  - **Free-tier privacy.** Google may use free-tier prompts and responses to improve its products, so switch to a paid key before handling real users' data.
  - **Tip.** On the free tier, `SCAN_CRON="17 */6 * * *"` and fewer default categories make the daily quota go further.
- **Demo mode**: with no AI key set, the server returns realistic generated offers around any location, so the whole app can be tried immediately.

### Instagram and Facebook

Besides web search, Pinch reads stores' own posts straight from Meta's Graph API (`server/src/social/`).

| Source | How Pinch reads it | What it needs |
|---|---|---|
| Any public Instagram **business or creator** account | Business Discovery, by username, through Pinch's own Instagram professional account | `META_IG_USER_ID` + `META_IG_ACCESS_TOKEN`, app approved for `instagram_basic` + `pages_read_engagement` (Advanced Access) |
| A business's **own** Page and linked Instagram | The business taps "Connect with Facebook" on `/business`; Pinch stores an encrypted Page token | `META_APP_ID` + `META_APP_SECRET`, `PUBLIC_URL`, app approved for `pages_show_list`, `pages_read_engagement`, `instagram_basic` |
| Any public Facebook Page | App token | Meta approval for **Page Public Content Access**, then `META_PPCA=true` |

How it flows:
1. **Pinch finds accounts automatically.** When discovery finds a store on the web, it also reports the store's Instagram username and Facebook Page, and Pinch starts following them. Admins can add accounts with `POST /v1/social/accounts`; businesses can connect their own.
2. **Polling.** Every 20 minutes (`SOCIAL_CRON`), each followed account that hasn't been checked for an hour (`SOCIAL_POLL_MINUTES`) is read. Connected Pages also send a webhook when they post, so their offers appear within about a minute.
3. **Filtering.** Each post is read once. Only recent posts (`SOCIAL_MAX_POST_AGE_DAYS`) that use promo wording, or are image-only flyers, are sent on.
4. **Extraction.** Claude reads the caption **and the image** (many offers exist only on a poster) and returns structured offers: discount, price, code and end date resolved against the post date. Giveaways, hiring posts and expired deals are skipped. Without an AI key, a simple caption matcher handles the obvious cases.
5. **Location.** Offers take the store's location from its Page or from discovery, and show in the feed with the real post photo and "Posted on Instagram · @handle". If the same deal was also found on the web, it is shown only once.

Safety and compliance:
- **Signing and encryption.** Every Graph call is signed with `appsecret_proof`, and Page tokens are encrypted at rest (AES-256-GCM).
- **Webhooks.** Payloads are checked against `X-Hub-Signature-256`.
- **Rate limits.** Pinch backs off when Meta's usage headers pass 75%.
- **Meta's required callbacks:**
  - `POST /v1/social/deauthorize` drops a business's tokens.
  - `POST /v1/social/data-deletion` deletes everything it connected and returns a confirmation URL.
- **Read-only.** Pinch only reads business content and never posts or messages.

Not covered (Meta doesn't allow it): personal accounts, Stories, and searching Instagram by location.

## Getting started

### 1. Run the API

```bash
cd server
npm install
cp .env.example .env      # add ANTHROPIC_API_KEY for live discovery (optional)
npm run dev               # http://localhost:8787
npm test                  # unit + API tests
```

### 2. Run the app

Voice recognition and Liquid Glass use native modules, so the app needs a **development build**. Expo Go won't work.

```bash
cd app
npm install
npx expo run:ios          # or: npx expo run:android
# or build in the cloud: npx eas-cli@latest build --profile development
```

In development the app connects to `http://<your-computer>:8787` automatically. For a deployed API, set `EXPO_PUBLIC_API_URL`.

**Push notifications:** run `npx eas-cli@latest init` once so the app has an EAS project ID. Local expiry reminders work without it.

### Maps

Offer pages show a small map of the store. iOS uses Apple Maps and needs no key. For Android, set `GOOGLE_MAPS_ANDROID_API_KEY` (a Google Maps SDK for Android key) when building. Without it, Android and web show a simple location card, and tapping either one opens directions.

### Configuration (server `.env`)

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | empty | Live discovery with Google Gemini (free tier works) |
| `ANTHROPIC_API_KEY` | empty | Live discovery with Claude |
| `AI_PROVIDER` | whichever key is set (Claude if both) | `gemini` or `anthropic` |
| `GEMINI_MODEL` / `GEMINI_RPM` | `gemini-flash-latest` / `8` | Gemini model, and a requests-per-minute cap to stay inside the free tier |
| `CACHE_TTL_MINUTES` | `180` | How long an area's offers stay fresh |
| `SCAN_CRON` | `17 */3 * * *` | Background hunter schedule |
| `MAX_SEARCHES_PER_DISCOVERY` | `6` | Web searches per area/category sweep (cost control) |
| `PUBLIC_URL` | `http://localhost:8787` | Public base URL (OAuth redirect, webhooks, business page) |
| `META_APP_ID` / `META_APP_SECRET` | empty | Meta app: business connect, webhooks, request signing |
| `META_GRAPH_VERSION` | `v24.0` | Graph API version; set it to the current one from Meta's changelog |
| `META_IG_USER_ID` / `META_IG_ACCESS_TOKEN` | empty | Pinch's Instagram professional account, for Business Discovery |
| `META_PPCA` | `false` | `true` once approved for Page Public Content Access |
| `META_WEBHOOK_VERIFY_TOKEN` | empty | Must match the verify token in Meta's webhook settings |
| `SOCIAL_CRON` / `SOCIAL_POLL_MINUTES` | `*/20 * * * *` / `60` | How often followed accounts are checked |
| `SOCIAL_MAX_POST_AGE_DAYS` | `21` | Ignore older posts |
| `TOKEN_SECRET` | the Meta app secret | Key for encrypting stored Page tokens |
| `ADMIN_TOKEN` | empty | Bearer token for `/v1/social/accounts` |

Meta app setup: add the products **Facebook Login for Business**, **Instagram** and **Webhooks**. Set the OAuth redirect to `PUBLIC_URL/v1/social/callback`, the Page webhook to `PUBLIC_URL/v1/social/webhook` (field `feed`), and the deauthorize and data-deletion URLs to the two routes above. Then submit for App Review and Business Verification for the permissions in the table above.

## Roadmap ideas

- Map view of deals (`expo-maps`)
- Geofenced "you're near a deal" alerts (`expo-location` geofencing)
- Home-screen widget showing today's best deal, and Siri / App Intents ("Hey Siri, ask Pinch for grocery deals")
- Receipt scanning to log savings automatically
- Postgres + PostGIS in place of the JSON store when scaling past one instance
- Direct integrations with merchant APIs and loyalty programmes
- TikTok business accounts (Display API) once a merchant connects
