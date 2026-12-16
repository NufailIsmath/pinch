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
- **Demo mode**: with no AI key set, the server returns realistic generated offers around any location, so the whole app can be tried immediately.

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

### Configuration (server `.env`)

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | empty (demo mode) | Turns on live web and social discovery |
| `CACHE_TTL_MINUTES` | `180` | How long an area's offers stay fresh |
| `SCAN_CRON` | `17 */3 * * *` | Background hunter schedule |
| `MAX_SEARCHES_PER_DISCOVERY` | `6` | Web searches per area/category sweep (cost control) |

## Roadmap ideas

- Map view of deals (`expo-maps`)
- Geofenced "you're near a deal" alerts (`expo-location` geofencing)
- Home-screen widget showing today's best deal, and Siri / App Intents ("Hey Siri, ask Pinch for grocery deals")
- Receipt scanning to log savings automatically
- Postgres + PostGIS in place of the JSON store when scaling past one instance
- Direct integrations with merchant APIs and loyalty programmes
