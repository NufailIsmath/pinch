import { discoverOffers, type RawOffer } from "../ai/discover.js";
import { cardKey } from "../lib/cards.js";
import { config } from "../config.js";
import { localCurrency } from "../lib/currency.js";
import { normaliseHours } from "../lib/hours.js";
import { cellKey, distanceKm } from "../lib/geo.js";
import { offerId } from "../lib/id.js";
import { isFresh, store } from "../store.js";
import type { Category, Geo, Intent, Offer } from "../types.js";
import { demoOffers } from "./demo.js";
import { follow, socialOffersNear } from "../social/ingest.js";
import { withCommunity } from "../community.js";

export function normalise(raw: RawOffer, origin: Geo, sourceAccount: string | null = null): Offer {
  const hasPos = raw.latitude != null && raw.longitude != null;
  const dist = hasPos ? distanceKm(origin, { lat: raw.latitude!, lng: raw.longitude! }) : null;
  const offer: Offer = {
    id: offerId(raw.store_name, raw.title, raw.source_url),
    title: raw.title,
    description: raw.description,
    storeName: raw.store_name,
    storeAddress: raw.store_address,
    category: raw.category,
    discountText: raw.discount_text,
    discountPercent: raw.discount_percent,
    price: raw.price,
    originalPrice: raw.original_price,
    // Sources often omit the code ("Rs 450", "£5"); assume the shopper's local currency.
    currency: raw.currency?.trim().toUpperCase() || (raw.price != null || raw.original_price != null ? localCurrency(origin) : null),
    promoCode: raw.promo_code,
    conditions: raw.conditions,
    cards: [...new Set((raw.cards ?? []).map((x) => x.trim()).filter(Boolean))].slice(0, 6),
    cardIds: [...new Set((raw.cards ?? []).map(cardKey).filter(Boolean))].slice(0, 6),
    validUntil: raw.valid_until,
    sourceUrl: raw.source_url,
    sourceType: raw.source_type,
    imageUrl: raw.image_url,
    sourceAccount,
    hours: normaliseHours(raw.opening_hours),
    lat: raw.latitude,
    lng: raw.longitude,
    distanceKm: dist == null ? null : Math.round(dist * 10) / 10,
    tags: raw.tags,
    foundAt: new Date().toISOString(),
    score: 0,
  };
  offer.score = baseScore(offer);
  return offer;
}

/** Higher is better: big discounts, close by, ending soon. */
export function baseScore(o: Offer): number {
  let s = 0;
  if (o.discountPercent != null) s += Math.min(o.discountPercent, 70) * 0.6;
  else if (/free|bogo|2 for 1|3 for 2/i.test(o.discountText)) s += 25;
  else s += 10;
  if (o.distanceKm != null) s += Math.max(0, 30 - o.distanceKm * 4);
  else s += 8;
  const days = daysLeft(o);
  if (days != null && days <= 2) s += 12;
  if (o.promoCode) s += 3;
  return Math.round(s * 10) / 10;
}

export function daysLeft(o: Pick<Offer, "validUntil">): number | null {
  if (!o.validUntil) return null;
  const end = Date.parse(`${o.validUntil}T23:59:59`);
  if (Number.isNaN(end)) return null;
  return Math.floor((end - Date.now()) / 86_400_000);
}

export const isExpired = (o: Offer) => {
  const d = daysLeft(o);
  return d != null && d < 0;
};

const inflight = new Map<string, Promise<Offer[]>>();

async function refresh(geo: Geo, category: Category, radiusKm: number, keywords?: string[]): Promise<Offer[]> {
  const cell = cellKey(geo);
  const key = `${cell}|${category}|${keywords?.join(",") ?? ""}`;
  const pending = inflight.get(key);
  if (pending) return pending;

  const job = (async () => {
    const raw = config.aiEnabled
      ? await discoverOffers({ geo, category, radiusKm, keywords })
      : config.demoData
        ? demoOffers(geo, category, radiusKm)
        : [];
    const offers = dedupe(raw.map((r) => normalise(r, geo))).filter((o) => !isExpired(o));
    await learnAccounts(raw, category).catch((e) => console.warn("[offers] could not follow accounts", e));
    if (!keywords?.length) {
      // Keep previous results if a refresh came back empty (e.g. transient error).
      if (offers.length || !(await store.getScan(cell, category))) await store.setScan(cell, category, offers);
    }
    return offers;
  })().finally(() => inflight.delete(key));

  inflight.set(key, job);
  return job;
}

/** Every store discovery finds becomes a social account Pinch keeps checking directly. */
async function learnAccounts(raw: RawOffer[], category: Category) {
  for (const r of raw) {
    const base = { name: r.store_name, category: r.category ?? category, lat: r.latitude, lng: r.longitude, address: r.store_address, hours: normaliseHours(r.opening_hours), origin: "discovered" as const };
    const ig = r.instagram_username?.trim().replace(/^@/, "");
    const fb = r.facebook_page?.trim().replace(/^.*facebook\.com\//, "").replace(/[/?].*$/, "");
    if (ig && /^[A-Za-z0-9._]{1,30}$/.test(ig)) await follow({ ...base, platform: "instagram", handle: ig });
    if (fb && /^[A-Za-z0-9.\-]{2,80}$/.test(fb)) await follow({ ...base, platform: "facebook", handle: fb });
  }
}

/** Same store + same badge = same deal, wherever it was found. Keeps the first. */
function dedupeSimilar(offers: Offer[]) {
  const seen = new Set<string>();
  return dedupe(offers).filter((o) => {
    const k = `${o.storeName.toLowerCase().replace(/[^a-z0-9]/g, "")}|${o.discountText.toLowerCase().replace(/\s+/g, "")}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function dedupe(offers: Offer[]) {
  const seen = new Map<string, Offer>();
  for (const o of offers) if (!seen.has(o.id)) seen.set(o.id, o);
  return [...seen.values()];
}

/** Re-anchor distances to the requester (cache cells are shared by nearby users). */
function relocate(offers: Offer[], geo: Geo): Offer[] {
  return offers.map((o) => {
    if (o.lat == null || o.lng == null) return o;
    const d = Math.round(distanceKm(geo, { lat: o.lat, lng: o.lng }) * 10) / 10;
    const next = { ...o, distanceKm: d };
    next.score = baseScore(next);
    return next;
  });
}

/**
 * Offers for an area + category. Serves cache instantly and refreshes in the
 * background when stale (stale-while-revalidate), so the feed is always ready.
 */
export async function offersFor(geo: Geo, category: Category, radiusKm: number): Promise<Offer[]> {
  const cell = cellKey(geo);
  const cached = await store.getScan(cell, category);
  let web: Offer[];
  if (cached && isFresh(cached)) web = cached.offers;
  else if (cached) {
    void refresh(geo, category, radiusKm).catch(() => {});
    web = cached.offers;
  } else web = await refresh(geo, category, radiusKm);
  // Posts read straight from stores' Instagram / Facebook win over the same deal found on the web.
  const merged = relocate(dedupeSimilar([...(await socialOffersNear(geo, category, radiusKm)), ...web]), geo);
  // Shoppers' "still on?" answers: hide deals reported ended, lift confirmed ones.
  return withCommunity(merged);
}

/** Warm the cache without waiting (used by the background hunter). */
export const refreshArea = (geo: Geo, category: Category, radiusKm: number) => refresh(geo, category, radiusKm);

export function matchesKeywords(o: Offer, keywords: string[]) {
  if (!keywords.length) return false;
  const hay = `${o.title} ${o.description ?? ""} ${o.storeName} ${o.tags.join(" ")}`.toLowerCase();
  return keywords.some((k) => hay.includes(k.toLowerCase()));
}

export function applyIntent(offers: Offer[], intent: Intent): Offer[] {
  return offers
    .filter((o) => !isExpired(o))
    .filter((o) => o.distanceKm == null || o.distanceKm <= intent.radiusKm * 1.25)
    .filter((o) => intent.maxPrice == null || o.price == null || o.price <= intent.maxPrice)
    .filter((o) => intent.minDiscountPercent == null || (o.discountPercent ?? 0) >= intent.minDiscountPercent)
    .map((o) => ({ o, hit: matchesKeywords(o, intent.keywords) }))
    // Exactly what was asked for comes first, then everything else by score.
    .sort((a, b) => Number(b.hit) - Number(a.hit) || b.o.score - a.o.score)
    .map(({ o }) => o);
}

/** Fulfil an assistant request: cached category feeds + a focused live hunt for keywords. */
export async function searchByIntent(geo: Geo, intent: Intent): Promise<Offer[]> {
  const radius = Math.min(Math.max(intent.radiusKm, 0.5), 50);
  const tasks: Promise<Offer[]>[] = intent.categories.map((c) => offersFor(geo, c, radius));
  if (intent.keywords.length && config.aiEnabled) {
    tasks.push(refresh(geo, intent.categories[0], radius, intent.keywords).then((o) => withCommunity(relocate(o, geo))));
  }
  const results = (await Promise.allSettled(tasks)).flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  return applyIntent(dedupe(results), { ...intent, radiusKm: radius }).slice(0, 40);
}
