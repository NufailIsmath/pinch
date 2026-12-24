import { billingEnabled, LIMITS } from "../billing/plan.js";
import { heuristicIntent, parseIntent } from "../ai/intent.js";
import { watchMatches } from "../jobs/hunter.js";
import { localCurrency } from "../lib/currency.js";
import { scriptOf, withEnglish, type Lang } from "../lib/lang.js";
import { takeSearch } from "../billing/plan.js";
import { newId } from "../lib/id.js";
import { rateLimiter } from "../lib/net.js";
import { cardKey, usesCard } from "../lib/cards.js";
import { daysLeftOf } from "../share/card.js";
import { shareUrl } from "../share/routes.js";
import { offersFor, searchByIntent } from "../sources/offers.js";
import { store } from "../store.js";
import { CATEGORIES, type Category, type Device, type Geo, type Offer, type WatchItem } from "../types.js";
import { WA_PREFIX } from "./alerts.js";
import { askLocation, sendText } from "./client.js";
import { MESSAGES } from "./messages.js";

/** What Pinch does with each message someone sends it on WhatsApp. */

export type Inbound = {
  from: string;
  id: string;
  type: string;
  text?: { body?: string };
  location?: { latitude: number; longitude: number };
};

/** WhatsApp gives coordinates only, so the dialling code tells us the country (and currency). */
const DIAL: [string, string, string][] = [
  ["94", "LK", "Asia/Colombo"], ["91", "IN", "Asia/Kolkata"], ["960", "MV", "Indian/Maldives"], ["971", "AE", "Asia/Dubai"],
  ["974", "QA", "Asia/Qatar"], ["966", "SA", "Asia/Riyadh"], ["92", "PK", "Asia/Karachi"], ["880", "BD", "Asia/Dhaka"],
  ["65", "SG", "Asia/Singapore"], ["60", "MY", "Asia/Kuala_Lumpur"], ["44", "GB", "Europe/London"], ["61", "AU", "Australia/Sydney"],
  ["1", "US", "America/New_York"],
];
export function countryOfNumber(phone: string): Pick<Geo, "countryCode" | "timezone"> {
  const hit = DIAL.find(([code]) => phone.startsWith(code));
  return hit ? { countryCode: hit[1], timezone: hit[2] } : {};
}

/** 40 messages an hour per chat: searches can cost AI calls. */
const limit = rateLimiter("whatsapp", 40, 3_600_000);

function line(o: Offer, i: number, mine: string[], m: (typeof MESSAGES)["en"]) {
  const card = o.cards?.length ? (usesCard(o, mine) ? m.yourCard : m.card)(o.cards.join(" / ")) : null;
  const days = daysLeftOf(o);
  const bits = [card, o.distanceKm != null ? `${o.distanceKm} km` : null, o.promoCode ? m.code(o.promoCode) : null, days == null ? null : m.ends(days, o.validUntil!)].filter(Boolean);
  return `${i + 1}. *${o.discountText}* at ${o.storeName}\n${o.title}${bits.length ? `\n_${bits.join(" · ")}_` : ""}\n${shareUrl(o.id)}`;
}

async function sendOffers(to: string, m: (typeof MESSAGES)["en"], intro: string, offers: Offer[], mine: string[] = []) {
  // Deals for a card they hold come first.
  const top = [...offers].sort((a, b) => Number(usesCard(b, mine)) - Number(usesCard(a, mine))).slice(0, 5);
  await Promise.all(top.map((o) => store.putShare(o)));
  await sendText(to, `${intro}\n\n${top.map((o, i) => line(o, i, mine, m)).join("\n\n")}`);
}

async function search(to: string, d: Device, text: string, lang: Lang) {
  const m = MESSAGES[lang];
  // The same daily allowance of AI searches as the app; after it, plain keyword search.
  const ai = await takeSearch(d.id);
  const intent = ai ? await parseIntent(withEnglish(text), d.radiusKm, localCurrency(d.location!)) : heuristicIntent(withEnglish(text), d.radiusKm);
  const { offers } = await searchByIntent(d.location!, intent, { wait: true });
  if (!offers.length) return void (await sendText(to, m.nothingNearby));
  // The AI's one-line reply is in the language they wrote; the offline fallback's is English.
  await sendOffers(to, m, lang === "en" || scriptOf(intent.reply) === lang ? intent.reply : m.searching, offers, d.whatsapp?.cards);
}

/** "tamil", "සිංහල" and friends switch language; otherwise the script of what they type does. */
const SWITCH: Record<string, Lang> = { english: "en", sinhala: "si", "සිංහල": "si", tamil: "ta", "தமிழ்": "ta" };
const STOP = new Set(["stop", "delete", "නවත්වන්න", "நிறுத்து"]);

const watchItem = (label: string): WatchItem => {
  const lower = label.toLowerCase();
  const category = (CATEGORIES as readonly string[]).includes(lower) ? (lower as Category) : undefined;
  return { id: newId(), kind: category ? "category" : "brand", label: label.slice(0, 80), ...(category ? { category } : {}) };
};

export async function handle(msg: Inbound): Promise<void> {
  const to = msg.from;
  if (!/^\d{6,20}$/.test(to) || !(await limit(to))) return;
  const id = `${WA_PREFIX}${to}`;
  const text = msg.text?.body?.trim().slice(0, 500) ?? "";
  const lower = text.toLowerCase();

  if (STOP.has(lower)) {
    const was = (await store.getDevice(id))?.whatsapp?.lang;
    await store.deleteDevice(id);
    return void (await sendText(to, MESSAGES[scriptOf(text) ?? was ?? "en"].stopped));
  }

  const prev = await store.getDevice(id);
  const lang: Lang = SWITCH[lower] ?? scriptOf(text) ?? prev?.whatsapp?.lang ?? "en";
  const m = MESSAGES[lang];
  const state = { ...prev?.whatsapp, lang, lastInboundAt: new Date().toISOString() };
  let d = await store.upsertDevice(id, { whatsapp: state });

  if (msg.type === "location" && msg.location) {
    const geo: Geo = { lat: msg.location.latitude, lng: msg.location.longitude, ...countryOfNumber(to) };
    const pending = state.pendingText;
    d = await store.upsertDevice(id, { location: geo, whatsapp: { ...state, pendingText: null } });
    if (pending) return search(to, d, pending, lang);
    const offers = (await Promise.all((["restaurants", "groceries"] as const).map((c) => offersFor(geo, c, d.radiusKm)))).flat().sort((a, b) => b.score - a.score);
    if (!offers.length) return void (await sendText(to, m.nothingYet));
    return sendOffers(to, m, m.bestDeals, offers, state.cards);
  }

  if (msg.type !== "text" || !text) return void (await sendText(to, `${m.textAndLocationOnly}\n\n${m.help}`));
  if (SWITCH[lower] || /^(hi|hello|hey|help|menu|start|ආයුබෝවන්|හායි|வணக்கம்)[!. ]*$/.test(lower)) {
    return void (d.location ? await sendText(to, m.help) : await askLocation(to, `${m.help}\n\n${m.whereAreYou}`));
  }

  if (lower === "list") {
    const items = d.watchlist.map((w) => `• ${w.label}`).join("\n");
    return void (await sendText(to, items ? m.watching(items) : m.emptyList));
  }

  const card = text.match(/^(remove\s+)?card\s+(.+)$/i);
  if (card) {
    const name = card[2].trim().slice(0, 60);
    const others = (state.cards ?? []).filter((x) => cardKey(x) !== cardKey(name));
    const cards = card[1] ? others : [...others, name].slice(-10);
    await store.upsertDevice(id, { whatsapp: { ...state, cards } });
    return void (await sendText(to, cards.length ? m.cards(cards.join(", ")) : m.noCards));
  }

  const unwatch = text.match(/^unwatch\s+(.+)$/i);
  if (unwatch) {
    const label = unwatch[1].trim().toLowerCase();
    const next = d.watchlist.filter((w) => w.label.toLowerCase() !== label);
    if (next.length === d.watchlist.length) return void (await sendText(to, m.notWatching(unwatch[1].trim())));
    await store.upsertDevice(id, { watchlist: next });
    return void (await sendText(to, m.unwatched(unwatch[1].trim())));
  }

  const watch = text.match(/^watch\s+(.+)$/i);
  if (watch) {
    const item = watchItem(watch[1].trim());
    if (d.watchlist.some((w) => w.label.toLowerCase() === item.label.toLowerCase())) return void (await sendText(to, m.already(item.label)));
    // A chat has no account, so it gets the Basic allowance once Pro is on sale.
    const max = billingEnabled() ? LIMITS.watches : 20;
    if (d.watchlist.length >= max) return void (await sendText(to, m.full(max)));
    d = await store.upsertDevice(id, { watchlist: [...d.watchlist, item] });
    const confirm = m.watch(item.label);
    if (!d.location) return void (await askLocation(to, `${confirm}\n\n${m.whereAreYou}`));
    const cats = item.category ? [item.category] : [...new Set<Category>(["restaurants", "groceries", ...d.interests])];
    const now = (await Promise.all(cats.map((c) => offersFor(d.location!, c, d.radiusKm)))).flat().filter((o) => watchMatches(item, o));
    if (!now.length) return void (await sendText(to, confirm));
    // Shown now, so not sent again as an alert.
    await store.upsertDevice(id, { notifiedOfferIds: [...d.notifiedOfferIds, ...now.map((o) => o.id)].slice(-1000) });
    return sendOffers(to, m, `${confirm}\n\n${m.onNow}`, now, state.cards);
  }

  if (!d.location) {
    await store.upsertDevice(id, { whatsapp: { ...state, pendingText: text } });
    return void (await askLocation(to, m.shareToFind));
  }
  return search(to, d, text, lang);
}
