# Store listing draft

Paste into App Store Connect and Play Console. Check every claim against the build you submit, and replace `yourdomain.com`.

## Text

| Field | Limit | Draft |
|---|---|---|
| Name | 30 | Pinch: Deals Near You |
| Subtitle (iOS) | 30 | Food, grocery and card offers |
| Keywords (iOS) | 100 | deals,offers,discount,sri lanka,colombo,restaurant,grocery,supermarket,bank card,promo |
| Short description (Play) | 80 | Find restaurant, grocery and shop offers near you in Sri Lanka. |
| Category | | Shopping (secondary: Food & Drink) |

**Description**

> Pinch finds offers near you: restaurants, groceries, cafés, fashion and more, gathered from shops' websites and social posts.
>
> • Browse by area, or use your location
> • Ask by typing or speaking: "cheap lunch within 1 km"
> • Save deals and get a reminder before they end
> • Watch a shop or product and hear when it has a new offer
> • See what shoppers say: still on, or ended
> • English, Sinhala and Tamil
>
> Browsing needs no account.
>
> Deals are summarised by AI from public posts. Check the terms in the store.
>
> **Pinch Pro** (optional): unlimited searches, saved deals and watches, your bank cards first, and flash-deal alerts an hour early. Monthly or yearly, renews automatically until cancelled in your store account settings.
> Terms: https://api.yourdomain.com/terms · Privacy: https://api.yourdomain.com/privacy

## Links

- Privacy policy: `https://api.yourdomain.com/privacy`
- Terms: `https://api.yourdomain.com/terms`
- Support: `https://api.yourdomain.com/support`
- Account deletion (Play asks for it): `https://api.yourdomain.com/delete-account`

## Screenshots

Discover, Nearby map, a deal, voice search, Saved, paywall. iPhone 6.9" and iPad 13" (the app says it supports tablets, so Apple asks for both; try it on an iPad first, or set `supportsTablet` to `false`). Use real deals.

## Review notes (paste for Apple and Google)

> Pinch lists offers in Sri Lanka. From outside Sri Lanka, tap the area name at the top to choose Colombo, Kandy, Galle or Negombo. No location permission or account is needed to browse.
> Sign-in (Apple, Google or email code) is only needed to sync and to buy Pinch Pro. Please use Sign in with Apple.
> Account deletion: Settings → Delete account.
> Report or confirm a deal: the "…" on any deal card.

## App privacy (Apple) and Data safety (Google)

Nothing is used for tracking or advertising. Encrypted in transit: yes. Users can ask for deletion: yes.

| Data | Collected | Linked to the person | Why |
|---|---|---|---|
| Precise location | Yes, if allowed or an area is chosen | Yes when signed in | App functionality |
| Email, name | Only with an account | Yes | App functionality |
| User ID, device ID | Yes (random app id; push token) | Yes | App functionality |
| Search text | Sent to the AI provider, not kept | No | App functionality |
| Product interaction (view, save, directions) | Yes | No (scrambled daily) | Analytics |
| Purchase history | With Pro (RevenueCat) | Yes | App functionality |
| Other user content (saved deals, watchlist, reports) | Yes | Yes | App functionality |
| Audio | No: speech is turned into text by the phone's own recogniser, which Apple or Google may process | | |
| Payment details, contacts, photos | No | | |

Also check what the RevenueCat, Google Sign-In and Supabase SDKs declare: their answers count as yours.
