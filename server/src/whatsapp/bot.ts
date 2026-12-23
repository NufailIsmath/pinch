import { parseIntent } from "../ai/intent.js";
import { watchMatches } from "../jobs/hunter.js";
import { localCurrency } from "../lib/currency.js";
import { newId } from "../lib/id.js";
import { rateLimiter } from "../lib/net.js";
import { cardKey, usesCard } from "../lib/cards.js";
import { endsLabel } from "../share/card.js";
import { shareUrl } from "../share/routes.js";
import { offersFor, searchByIntent } from "../sources/offers.js";
import { store } from "../store.js";
import { CATEGORIES, type Category, type Device, type Geo, type Offer, type WatchItem } from "../types.js";
import { WA_PREFIX } from "./alerts.js";
import { askLocation, sendText } from "./client.js";

/** What Pinch does with each message someone sends it on WhatsApp. */

export type Inbound = {
  from: string;
  id: string;
  type: string;
  text?: { body?: string };
  location?: { latitude: number; longitude: number };
};

const HELP = `*pinch.* finds deals near you.

• Send your location (📎 → Location)
• Ask for anything: "pizza under 2000", "grocery offers"
• *card HNB* – show me that card's deals first
• *remove card HNB*
• *watch Keells* – tell me about new deals
• *unwatch Keells*
• *list* – your watchlist
• *stop* – delete everything I keep about you`;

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
const limit = rateLimiter(40, 3_600_000);

function line(o: Offer, i: number, mine: string[]) {
  const card = o.cards?.length ? `${usesCard(o, mine) ? "your " : ""}${o.cards.join(" / ")} card` : null;
  const bits = [card, o.distanceKm != null ? `${o.distanceKm} km` : null, o.promoCode ? `code ${o.promoCode}` : null, endsLabel(o)].filter(Boolean);
  return `${i + 1}. *${o.discountText}* at ${o.storeName}\n${o.title}${bits.length ? `\n_${bits.join(" · ")}_` : ""}\n${shareUrl(o.id)}`;
}

async function sendOffers(to: string, intro: string, offers: Offer[], mine: string[] = []) {
  // Deals for a card they hold come first.
  const top = [...offers].sort((a, b) => Number(usesCard(b, mine)) - Number(usesCard(a, mine))).slice(0, 5);
  await Promise.all(top.map((o) => store.putShare(o)));
  await sendText(to, `${intro}\n\n${top.map((o, i) => line(o, i, mine)).join("\n\n")}`);
}

async function search(to: string, d: Device, text: string) {
  const intent = await parseIntent(text, d.radiusKm, localCurrency(d.location!));
  const offers = await searchByIntent(d.location!, intent);
  if (!offers.length) return void (await sendText(to, "Nothing matching nearby right now. Try a wider distance, or send *watch* followed by a store name and I'll tell you when something appears."));
  await sendOffers(to, intent.reply, offers, d.whatsapp?.cards);
}

const watchItem = (label: string): WatchItem => {
  const lower = label.toLowerCase();
  const category = (CATEGORIES as readonly string[]).includes(lower) ? (lower as Category) : undefined;
  return { id: newId(), kind: category ? "category" : "brand", label: label.slice(0, 80), ...(category ? { category } : {}) };
};

export async function handle(msg: Inbound): Promise<void> {
  const to = msg.from;
  if (!/^\d{6,20}$/.test(to) || !limit(to)) return;
  const id = `${WA_PREFIX}${to}`;
  const text = msg.text?.body?.trim().slice(0, 500) ?? "";
  const lower = text.toLowerCase();

  if (lower === "stop" || lower === "delete") {
    await store.deleteDevice(id);
    return void (await sendText(to, "Done. I've deleted your location and watchlist, and you won't get any more alerts. Message me any time to start again."));
  }

  const prev = await store.getDevice(id);
  const state = { ...prev?.whatsapp, lastInboundAt: new Date().toISOString() };
  let d = await store.upsertDevice(id, { whatsapp: state });

  if (msg.type === "location" && msg.location) {
    const geo: Geo = { lat: msg.location.latitude, lng: msg.location.longitude, ...countryOfNumber(to) };
    const pending = state.pendingText;
    d = await store.upsertDevice(id, { location: geo, whatsapp: { ...state, pendingText: null } });
    if (pending) return search(to, d, pending);
    const offers = (await Promise.all((["restaurants", "groceries"] as const).map((c) => offersFor(geo, c, d.radiusKm)))).flat().sort((a, b) => b.score - a.score);
    if (!offers.length) return void (await sendText(to, "Got your location. I haven't found anything close by yet. Ask me for something specific, like \"pizza\"."));
    return sendOffers(to, "Got it. The best deals near you:", offers, state.cards);
  }

  if (msg.type !== "text" || !text) return void (await sendText(to, `I can read text and locations for now.\n\n${HELP}`));
  if (/^(hi|hello|hey|help|menu|start)[!. ]*$/.test(lower)) {
    return void (d.location ? await sendText(to, HELP) : await askLocation(to, `${HELP}\n\nFirst, where are you?`));
  }

  if (lower === "list") {
    const items = d.watchlist.map((w) => `• ${w.label}`).join("\n");
    return void (await sendText(to, items ? `You're watching:\n${items}` : "Your watchlist is empty. Try *watch Keells*."));
  }

  const card = text.match(/^(remove\s+)?card\s+(.+)$/i);
  if (card) {
    const name = card[2].trim().slice(0, 60);
    const others = (state.cards ?? []).filter((x) => cardKey(x) !== cardKey(name));
    const cards = card[1] ? others : [...others, name].slice(-10);
    await store.upsertDevice(id, { whatsapp: { ...state, cards } });
    return void (await sendText(to, cards.length ? `Your cards: ${cards.join(", ")}. Their deals come first.` : "No cards saved."));
  }

  const unwatch = text.match(/^unwatch\s+(.+)$/i);
  if (unwatch) {
    const label = unwatch[1].trim().toLowerCase();
    const next = d.watchlist.filter((w) => w.label.toLowerCase() !== label);
    if (next.length === d.watchlist.length) return void (await sendText(to, `You weren't watching "${unwatch[1].trim()}". Send *list* to see what you are.`));
    await store.upsertDevice(id, { watchlist: next });
    return void (await sendText(to, `Stopped watching ${unwatch[1].trim()}.`));
  }

  const watch = text.match(/^watch\s+(.+)$/i);
  if (watch) {
    const item = watchItem(watch[1].trim());
    if (d.watchlist.some((w) => w.label.toLowerCase() === item.label.toLowerCase())) return void (await sendText(to, `You're already watching ${item.label}.`));
    if (d.watchlist.length >= 20) return void (await sendText(to, "That's the most I can watch (20). Remove one with *unwatch* first."));
    d = await store.upsertDevice(id, { watchlist: [...d.watchlist, item] });
    const confirm = `Watching *${item.label}*. I'll message you about new deals. Reply STOP to end.`;
    if (!d.location) return void (await askLocation(to, `${confirm}\n\nWhere are you?`));
    const cats = item.category ? [item.category] : [...new Set<Category>(["restaurants", "groceries", ...d.interests])];
    const now = (await Promise.all(cats.map((c) => offersFor(d.location!, c, d.radiusKm)))).flat().filter((o) => watchMatches(item, o));
    if (!now.length) return void (await sendText(to, confirm));
    // Shown now, so not sent again as an alert.
    await store.upsertDevice(id, { notifiedOfferIds: [...d.notifiedOfferIds, ...now.map((o) => o.id)].slice(-1000) });
    return sendOffers(to, `${confirm}\n\nOn right now:`, now, state.cards);
  }

  if (!d.location) {
    await store.upsertDevice(id, { whatsapp: { ...state, pendingText: text } });
    return void (await askLocation(to, "Share your location and I'll find that near you."));
  }
  return search(to, d, text);
}
