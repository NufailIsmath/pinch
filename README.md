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
- **"Still on?"** Every offer asks shoppers who went there whether the deal worked. Each person's answer counts once, and their latest answer is the one that counts. A signed-in person counts once per account. Signed-out phones count once per network (one Wi-Fi or mobile connection, an IPv6 /64), so making up device ids or reinstalling the app adds nothing. Each network, and each account, can send 30 answers an hour. Networks are stored only as a keyed hash. Recently confirmed deals rank higher and show "Confirmed 2h ago". When two or more people say a deal has ended and nobody has confirmed it since, it leaves the feed, the assistant and watchlist alerts. Its page stays reachable and says why. Marking a deal as used counts as a confirmation.
- **Share to WhatsApp.** Sharing a deal creates a short public link (`PUBLIC_URL/o/<id>`). Its preview tags make WhatsApp, iMessage and Telegram show a card: the store, the discount in big orange type, the price, the promo code, when it ends, and the Pinch wordmark. The server keeps a copy of every shared offer, so links keep working after the offer leaves the cache. Opening the link shows a small page with "Open in Pinch" (`pinch://offer/<id>`) and directions. The offer screen also has a one-tap "Send on WhatsApp". The card is drawn with Skia (`@napi-rs/canvas`), which shapes Sinhala and Tamil properly, so local store names and titles look right. Its fonts are in `server/assets/fonts`: Inter, Noto Sans Sinhala and Noto Sans Tamil, all under the SIL Open Font License (licence files alongside).
- **Savings tracker.** "I used this" adds up how much Pinch has saved you.
- **Accounts and sync.** Sign in with Apple, Google or an email code (optional) and your saved deals, watchlist, savings and preferences follow you to every phone. Signing in on a phone that already has deals keeps them. Edits made on two phones at once are merged, so neither phone's additions or removals are lost. Accounts can be deleted from Settings.
- **Pinch Pro (optional).** A monthly or annual subscription through Apple or Google removes the Basic limits. See "Basic and Pro".
- **Local currency.** Prices follow where you are, not your phone's language: the country from your location sets the currency (LKR in Colombo, GBP in London, EUR in Berlin). Offers that don't state a currency are assumed local, price limits like "under Rs 1500" or "under £8" are understood, and savings are totalled per currency instead of mixed together.
- **Design.** A quiet, three-tone system: ink and canvas (black and white, flipped in dark mode) do almost all the work, and one accent orange is reserved for deals and urgency so savings are what your eye lands on. No emoji: real store photos when a source has them, otherwise the discount itself set as bold type, plus SF Symbols / Material icons. Liquid Glass is used only on floating controls (tab bar, composer, overlay buttons), with springy haptic taps, light and dark mode, and accessibility labels throughout.

## Architecture

```
pinch/
├── app/      Expo (React Native) app: iOS + Android
└── server/   API copies + one worker for searching and alerts (Node, TypeScript, Hono)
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
- **Area cache** (`server/src/sources/offers.ts`): users within about 5 km share results. Cached results are served instantly. A new or stale area is queued for the worker, and the app checks back until the results are in, so no request waits on a web search.
- **Worker** (`server/src/jobs/`): the only process that searches the web, reads shops' posts and answers WhatsApp. The API queues jobs in the database, and rate limits and daily quotas are counted there too, so any number of API copies behave as one.
- **Hunter** (`server/src/jobs/hunter.ts`): on a cron schedule it refreshes every active area, matches each device's watchlist and sends push notifications.
- **AI providers**: Claude (`ANTHROPIC_API_KEY`) or Gemini (`GEMINI_API_KEY`; finding deals needs billing turned on, because a new free-tier key is refused Google Search). The same three jobs run on either one: understanding requests, live discovery, and reading social posts.
  - **Discovery.** Gemini uses Google Search grounding. Answers that weren't grounded in a search are thrown away, and links the model can't back up are replaced by the page Google returned.
  - **Request limits.** Every Gemini call goes through one queue that stays under `GEMINI_RPM` and waits out 429s. When the free daily quota runs out, Pinch keeps serving cached offers and uses its built-in keyword matcher until the quota resets.
  - **Free-tier privacy.** Google may use free-tier prompts and responses to improve its products, so switch to a paid key before handling real users' data.
  - **Tip.** To spend less, `SCAN_CRON="17 */6 * * *"` and fewer default categories mean fewer searches.
- **Storage** (`server/src/db/`): with `DATABASE_URL` set, everything lives in Postgres + PostGIS, so "offers near me" is an indexed `ST_DWithin` query and several API servers can share one database. Migrations run at startup. Without it, the server keeps a JSON file in `DATA_DIR`, which is fine for trying Pinch out on one machine.
- **Accounts** (`server/src/auth/`): Supabase Auth signs people in; the server checks Supabase's token itself (shared secret or published keys) without calling Supabase on each request. Browsing needs no account and creates no session. Sync is per field: preferences use last-writer-wins, and lists (saved, watchlist, used) use a three-way merge on the phone. A signed-in phone's deal alerts follow the account's watchlist.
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

## Pinch on WhatsApp

People can use Pinch without installing anything, by messaging your WhatsApp business number:

- Send a location (WhatsApp's own button) to get the best deals nearby.
- Ask in plain words: "pizza under 2000", "grocery offers".
- *watch Keells*, *unwatch Keells*, *list*: a watchlist with alerts.
- *stop*: deletes their location and watchlist.

Alerts inside 24 hours of the person's last message are ordinary messages. After that WhatsApp only allows an approved template, so without `WHATSAPP_ALERT_TEMPLATE` nothing is sent. Voice notes and photos aren't read yet, The country (for currency) comes from the dialling code. Each chat can send 40 messages an hour.

Setup, in [Meta for Developers](https://developers.facebook.com/):

1. Add the **WhatsApp** product to your app. Meta provides a test number; a real number needs business verification.
2. Set the webhook to `PUBLIC_URL/v1/whatsapp/webhook`, with your own verify token, and subscribe to `messages`.
3. Set `WHATSAPP_TOKEN` (a permanent System User token), `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` and `WHATSAPP_APP_SECRET` (defaults to `META_APP_SECRET`).
4. For alerts after 24 hours, create a template whose body has `{{1}}` (the deal) and `{{2}}` (the link), for example "New on your Pinch watchlist: {{1}}. See it here: {{2}} Reply STOP to end alerts." Once approved, set `WHATSAPP_ALERT_TEMPLATE` to its name (and `WHATSAPP_TEMPLATE_LANG`, default `en`).

## Bank and card offers

Many deals need a particular bank's card. Pinch records which (from web search, shops' posts, or demo data), and shoppers pick their banks in Settings or by sending *card HNB* on WhatsApp. Deals for a card they hold are labelled "With your HNB card" and listed first; others say which card is needed. Only the bank name is stored, never card numbers. The bank choices are preset for Sri Lanka and India; elsewhere they are Visa, Mastercard and American Express.

## Areas and permissions

The app opens on Colombo 03 and asks for nothing. **Switch area** in the header lists Colombo 01–15, Kandy, Galle and Negombo; location is requested only on **Near me** or **Use my current location**. Engineering and store rules are in `CLAUDE.md`, and their status in `PROGRESS.md`.

## Sinhala and Tamil

Share cards show both scripts. On WhatsApp, writing in Sinhala or Tamil (or sending *සිංහල*, *தமிழ்*, *english*) switches the replies; commands such as *watch* stay in English, and deal titles stay as the shop wrote them. Common search words are understood even without an AI key. In the app, the language is picked on the first screen or in Settings. It changes every screen, reminders and voice search; voice works only where the phone's recogniser supports it. Push alerts follow the app's language (`server/src/lib/alertText.ts`). The server writes errors in English; the app translates the ones people can see. Have native readers check `app/src/lib/strings.ts` and `server/src/whatsapp/messages.ts`. `npm run check:strings` (in `app/`) fails if a string lacks a translation.

## Business dashboard

Shops see how shoppers used their deals over the last 30 days: views, saves and direction taps, per day and per deal. Only totals; each phone counts once per deal per day. You make each shop's private link and send it to them:

```bash
curl -X POST https://YOUR_DOMAIN/v1/admin/business-link \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H "content-type: application/json" \
  -d '{"store":"Keells"}'
```

Check who is asking before you send a link. Shops are matched by name, so two shops with the same name share numbers, and every branch of a chain is counted together. Changing `ADMIN_TOKEN` cancels all links. Opening a shared link in a browser counts as a view (link-preview bots don't); views inside WhatsApp can't be counted.

## Trust and store requirements

- **Report this deal:** three different people hide a deal until a moderator restores it (`/v1/admin/reports`, with `ADMIN_TOKEN`).
- **Public pages:** `/privacy`, `/terms` and `/support` (set `SUPPORT_EMAIL`).
- **Account deletion** (`DELETE /api/account`) removes the synced data and the Supabase user, and also revokes Sign in with Apple when `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` are set.
- **CI:** GitHub Actions type-checks and tests the server (file store and PostGIS), builds its image and bundles the app.

## Hosting

[`deploy/`](deploy/README.md) has a one-command setup for an EC2 instance: nginx with HTTPS and load balancing, several API copies, a background worker and Postgres.

## Getting started

### 1. Run the API

```bash
cd server
npm install
cp .env.example .env      # add ANTHROPIC_API_KEY for live discovery (optional)
npm run dev               # http://localhost:8787
npm test                  # unit + API tests
```

Data goes to `server/data/store.json` by default. To use Postgres instead (recommended beyond one server), point `DATABASE_URL` at a database where the PostGIS extension is available, for example `docker run -p 5432:5432 -e POSTGRES_PASSWORD=pinch postgis/postgis` and `DATABASE_URL=postgres://postgres:pinch@localhost:5432/postgres`. Tables are created on first start. To run the storage tests against it too, set `TEST_DATABASE_URL` to a separate, throwaway database (the tests wipe it).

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

### Sign-in (Supabase Auth)

Sign-in is optional. Until it is set up, the Settings screen says so and everything stays on the phone.

1. Create a project at [supabase.com](https://supabase.com). Give the server `SUPABASE_URL`, `SUPABASE_JWT_SECRET` and `SUPABASE_SERVICE_ROLE_KEY` (secret: it is only used to delete accounts). Build the app with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
2. **Email code:** in Authentication → Email Templates, put `{{ .Token }}` in the "Magic Link" and "Confirm signup" templates so people get a code. Set up your own SMTP sender before launch; the built-in one is heavily limited.
3. **Apple** (iOS): turn on *Sign in with Apple* for the bundle id `io.codinglegends.pinch`, then enable the Apple provider in Supabase with that bundle id as a client id.
4. **Google:** create OAuth clients of type *Web*, *iOS* and *Android* (package `io.codinglegends.pinch` plus your signing SHA-1). Enable the Google provider in Supabase with all the client ids, and turn on *Skip nonce checks* (the iOS Google SDK sends none). Build the app with `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`.

For laptop testing without Supabase, run the server with `NODE_ENV=development` and send `X-Dev-User-Id: yourname`. It is refused in every other setup.

### Basic and Pro

| | Basic (free) | Pinch Pro |
|---|---|---|
| AI / voice searches | 5 a day | unlimited |
| Saved deals | 5 | unlimited |
| Watched shops or products | 1 | unlimited |
| "My bank cards" in the app | | ✓ |

Limits apply only once the server has `REVENUECAT_WEBHOOK_SECRET`; without a way to buy Pro, nobody is limited. Guests get Basic limits. Buying needs an account, so Pro follows the person. To set it up:

1. In App Store Connect and Play Console, create these two subscriptions. The app shows whatever price the store returns, so prices can change without an app update.

   | Product id | Period | App Store (USD) | Google Play (LKR) |
   |---|---|---|---|
   | `pinch_pro_monthly` | 1 month | 1.49 | 449 |
   | `pinch_pro_annual` | 1 year | 12.99 | 3,990 |

   Annual is about a quarter cheaper than twelve months. For comparison, Spotify Premium Individual in Sri Lanka was LKR 749 a month in December 2026. Sri Lankan App Store accounts appear to be billed in US dollars (from user reports; check the price preview in App Store Connect). Join Apple's Small Business Program for the 15% commission. No free trial: the paywall doesn't describe one.
2. In RevenueCat, add them to the current offering (as the *Monthly* and *Annual* packages) with an entitlement called `pro`.
3. Add a webhook to `PUBLIC_URL/v1/webhooks/revenuecat` with the Authorization header set to your `REVENUECAT_WEBHOOK_SECRET`.
4. Build the app with `EXPO_PUBLIC_REVENUECAT_IOS_KEY` and `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`.

Set up the server and the app together: limits without store keys in the app would leave people with no way to upgrade.

### Configuration (server `.env`)

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | empty | Live discovery with Google Gemini (needs billing turned on for Google Search) |
| `ANTHROPIC_API_KEY` | empty | Live discovery with Claude |
| `AI_PROVIDER` | whichever key is set (Claude if both) | `gemini` or `anthropic` |
| `GEMINI_MODEL` / `GEMINI_RPM` | `gemini-flash-latest` / `8` | Gemini model, and a requests-per-minute cap to stay inside your limits |
| `DATABASE_URL` | empty | Postgres + PostGIS; without it data is kept in `DATA_DIR` |
| `DATA_DIR` | `./data` | Where the JSON store lives when there's no database |
| `SUPABASE_URL` / `SUPABASE_JWT_SECRET` | empty | Who can sign in; empty turns sign-in off |
| `SUPABASE_SERVICE_ROLE_KEY` | empty | Secret. Needed to delete accounts |
| `REVENUECAT_WEBHOOK_SECRET` / `REVENUECAT_ENTITLEMENT` | empty / `pro` | Purchases; the secret also switches Basic limits on |
| `APPLE_BUNDLE_IDS` | `io.codinglegends.pinch` | Used to revoke Sign in with Apple on account deletion |
| `CACHE_TTL_MINUTES` | `180` | How long an area's offers stay fresh |
| `SCAN_CRON` | `17 */3 * * *` | Background hunter schedule |
| `MAX_SEARCHES_PER_DISCOVERY` | `6` | Web searches per area/category sweep (cost control) |
| `PUBLIC_URL` | `http://localhost:8787` | Public base URL (OAuth redirect, webhooks, business page, shared deal links). It must be reachable from the internet for WhatsApp to show link previews |
| `META_APP_ID` / `META_APP_SECRET` | empty | Meta app: business connect, webhooks, request signing |
| `META_GRAPH_VERSION` | `v24.0` | Graph API version; set it to the current one from Meta's changelog |
| `META_IG_USER_ID` / `META_IG_ACCESS_TOKEN` | empty | Pinch's Instagram professional account, for Business Discovery |
| `META_PPCA` | `false` | `true` once approved for Page Public Content Access |
| `META_WEBHOOK_VERIFY_TOKEN` | empty | Must match the verify token in Meta's webhook settings |
| `SOCIAL_CRON` / `SOCIAL_POLL_MINUTES` | `*/20 * * * *` / `60` | How often followed accounts are checked |
| `SOCIAL_MAX_POST_AGE_DAYS` | `21` | Ignore older posts |
| `TOKEN_SECRET` | the Meta app secret | Key for encrypting stored Page tokens and hashing voters' networks |
| `RUN_JOBS` | `true` | `true` only on the worker: the deal hunter and the job queue |
| `LOG_REQUESTS` | `true` | Set `false` to stop logging request lines, which include coordinates |
| `TRUST_PROXY` | `false` | Set `true` behind a load balancer or proxy so the client address is read from the last `X-Forwarded-For` entry. Leave it off otherwise, since anyone can send that header |
| `ADMIN_TOKEN` | empty | Bearer token for `/v1/social/accounts` |

Meta app setup: add the products **Facebook Login for Business**, **Instagram** and **Webhooks**. Set the OAuth redirect to `PUBLIC_URL/v1/social/callback`, the Page webhook to `PUBLIC_URL/v1/social/webhook` (field `feed`), and the deauthorize and data-deletion URLs to the two routes above. Then submit for App Review and Business Verification for the permissions in the table above.

## Store builds

`preview` and `production` builds read their settings from EAS environments, so nothing about your server is committed:

```bash
cd app
npx eas-cli env:create --environment production --name EXPO_PUBLIC_API_URL --value https://api.yourdomain.com --visibility plaintext
```

Add the other `EXPO_PUBLIC_…` values from `app/.env.example` the same way. A build stops if the API address is missing or a placeholder. Listing text, review notes and privacy answers are drafted in [`docs/store-listing.md`](docs/store-listing.md).

Pro's flash-deal alerts: a watched deal ending today or tomorrow reaches Pro phones at once and others an hour after it is found (only while billing is on).

## Roadmap ideas

- Map view of deals (`expo-maps`)
- Geofenced "you're near a deal" alerts (`expo-location` geofencing)
- Home-screen widget showing today's best deal, and Siri / App Intents ("Hey Siri, ask Pinch for grocery deals")
- Receipt scanning to log savings automatically
- Direct integrations with merchant APIs and loyalty programmes
- TikTok business accounts (Display API) once a merchant connects
