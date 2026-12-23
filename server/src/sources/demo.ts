import type { Category, Geo, SourceType } from "../types.js";
import type { RawOffer } from "../ai/discover.js";
import { demoAmount, formatMoney, localCurrency } from "../lib/currency.js";

/**
 * Demo source: realistic, deterministic offers around any location.
 * Used when no AI key is configured so the app is fully explorable in development.
 */
type Template = [store: string, title: string, discount: string, pct: number | null, price: number | null, was: number | null, tags: string[]];

const T: Partial<Record<Category, Template[]>> = {
  restaurants: [
    ["Ember & Oak Grill", "Half-price burgers every weekday lunch", "50% OFF", 50, 6.5, 13, ["lunch", "weekday"]],
    ["Napoli Slice Co.", "Buy 1 large pizza, get 1 free", "BOGO", 50, 14, 28, ["pizza", "dinner", "delivery"]],
    ["Saffron Table", "Family biryani bucket + 4 drinks", "25% OFF", 25, 22, 29.5, ["family", "dinner"]],
    ["Tokyo Roll Bar", "Happy hour sushi platters 4–7pm", "30% OFF", 30, 17.5, 25, ["sushi", "happy hour"]],
    ["Green Bowl Kitchen", "Free smoothie with any bowl", "FREE ITEM", null, 11, null, ["vegan", "healthy"]],
    ["Smokehouse 92", "Ribs & wings combo for two", "35% OFF", 35, 24, 37, ["bbq", "weekend"]],
  ],
  groceries: [
    ["FreshCart Market", "Weekly flyer: fresh fruit & veg", "UP TO 40% OFF", 40, null, null, ["produce", "weekly flyer"]],
    ["DailyMart", "Milk 2L — member price", "20% OFF", 20, 2.4, 3, ["dairy", "members"]],
    ["Harvest Basket", "Buy 2 get 1 free on rice & grains", "3 FOR 2", 33, null, null, ["pantry", "bulk"]],
    ["Corner Grocer", "Free delivery over {30} this week", "FREE DELIVERY", null, null, null, ["delivery"]],
    ["ValuePlus Supermarket", "Weekend meat & seafood sale", "25% OFF", 25, null, null, ["weekend", "meat"]],
  ],
  cafes: [
    ["Bean There Café", "Any latte + croissant combo", "ONLY {5}", 28, 5, 7, ["breakfast", "coffee"]],
    ["Daily Grind", "Second coffee half price", "50% OFF 2ND", 25, null, null, ["coffee"]],
    ["Crumb & Co. Bakery", "End-of-day pastries", "60% OFF", 60, null, null, ["bakery", "evening"]],
  ],
  fashion: [
    ["Urban Thread", "Mid-season sale on denim", "40% OFF", 40, null, null, ["denim", "sale"]],
    ["Stride Footwear", "Sneakers — extra 15% with code", "EXTRA 15%", 15, null, null, ["sneakers", "code"]],
  ],
  electronics: [
    ["CircuitHub", "Wireless earbuds flash deal", "30% OFF", 30, 49, 70, ["audio", "flash sale"]],
    ["ByteStore", "Trade-in bonus on phones", "UP TO {150} OFF", null, null, null, ["phones", "trade-in"]],
  ],
  beauty: [
    ["Glow Studio", "Facial + blow-dry weekday package", "35% OFF", 35, 45, 70, ["spa", "weekday"]],
    ["Bloom Cosmetics", "Free mini with any skincare purchase", "FREE GIFT", null, null, null, ["skincare"]],
  ],
  pharmacy: [
    ["WellCare Pharmacy", "Vitamins & supplements", "BUY 1 GET 1 50%", 25, null, null, ["vitamins"]],
  ],
  fuel: [
    ["QuickFuel", "Save on every litre with the app", "{0.08}/L OFF", 5, null, null, ["app", "fuel"]],
  ],
  entertainment: [
    ["Starlight Cinemas", "Tuesday tickets", "{7} TUESDAYS", 40, 7, 12, ["movies", "tuesday"]],
    ["Pixel Arcade", "Unlimited play happy hour", "2 HRS FOR 1", 50, null, null, ["games"]],
  ],
  home: [["Nest & Co.", "Kitchen essentials clearance", "UP TO 50% OFF", 50, null, null, ["kitchen", "clearance"]]],
  travel: [["Harbour View Hotel", "Weekend staycation", "30% OFF", 30, null, null, ["staycation"]]],
};

const pick = <T,>(list: T[], r: () => number) => list[Math.floor(r() * list.length)];

const SOURCES: SourceType[] = ["instagram", "website", "facebook", "deal_site", "flyer", "tiktok", "app"];

function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Typical opening hours per category (Monday first), so the demo shows "Open now". */
const HOURS: Partial<Record<Category, string[][]>> = {
  restaurants: [Array(7).fill("11:00-23:00"), [...Array(6).fill("11:00-15:00,18:00-23:00"), "12:00-22:00"]],
  cafes: [[...Array(5).fill("07:00-20:00"), "08:00-21:00", "08:00-18:00"]],
  groceries: [Array(7).fill("08:00-22:00"), [...Array(6).fill("07:00-23:00"), "08:00-20:00"]],
  pharmacy: [Array(7).fill("08:00-22:00"), Array(7).fill("00:00-24:00")],
  fuel: [Array(7).fill("00:00-24:00")],
  entertainment: [[...Array(4).fill("10:00-24:00"), "10:00-02:00", "10:00-02:00", "10:00-24:00"]],
};
const DEFAULT_HOURS = [[...Array(6).fill("10:00-21:00"), "closed"], Array(7).fill("10:00-20:00")];

/** A couple of demo deals are card-only, using well-known local banks. */
const DEMO_BANKS: Record<string, [string, string]> = { LKR: ["Commercial Bank", "HNB"], INR: ["HDFC Bank", "ICICI Bank"] };
const CARD_DEALS: Record<string, number> = { "Saffron Table": 0, "ValuePlus Supermarket": 1 };

/** "{5}" in a template -> that many US dollars' worth of local money, e.g. "Rs. 1,500". */
const localise = (text: string, currency: string) =>
  text.replace(/\{(\d+(?:\.\d+)?)\}/g, (_, usd) => formatMoney(demoAmount(Number(usd), currency), currency));

export function demoOffers(geo: Geo, category: Category, radiusKm: number): RawOffer[] {
  const list = T[category] ?? [];
  const currency = localCurrency(geo) ?? "USD";
  const r = rng(`${geo.lat.toFixed(2)}|${geo.lng.toFixed(2)}|${category}`);
  return list.map(([store, title, discount, pct, price, was, tags], i) => {
    const bearing = r() * 2 * Math.PI;
    const dist = 0.2 + r() * Math.max(0.5, radiusKm * 0.9);
    const lat = geo.lat + (dist / 111) * Math.cos(bearing);
    const lng = geo.lng + (dist / (111 * Math.cos((geo.lat * Math.PI) / 180))) * Math.sin(bearing);
    const days = 1 + Math.floor(r() * 10);
    const source = SOURCES[(i + Math.floor(r() * 7)) % SOURCES.length];
    const slug = store.toLowerCase().replace(/[^a-z]+/g, "");
    return {
      title: localise(title, currency),
      description: `${localise(title, currency)} at ${store}. Spotted automatically by Pinch.`,
      store_name: store,
      store_address: geo.city ? `${Math.ceil(r() * 300)} Main St, ${geo.city}` : null,
      category,
      discount_text: localise(discount, currency),
      discount_percent: pct,
      price: price == null ? null : demoAmount(price, currency),
      original_price: was == null ? null : demoAmount(was, currency),
      currency: price ? currency : null,
      promo_code: r() > 0.7 ? `PINCH${Math.ceil(r() * 90 + 9)}` : null,
      conditions: r() > 0.5 ? "While stocks last. Selected branches." : null,
      cards: store in CARD_DEALS && DEMO_BANKS[currency] ? [DEMO_BANKS[currency][CARD_DEALS[store]]] : [],
      valid_until: new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10),
      source_url:
        source === "instagram" ? `https://instagram.com/${slug}` :
        source === "facebook" ? `https://facebook.com/${slug}` :
        source === "tiktok" ? `https://tiktok.com/@${slug}` :
        `https://example.com/${slug}/offers`,
      source_type: source,
      image_url: null,
      latitude: lat,
      longitude: lng,
      tags,
      opening_hours: pick(HOURS[category] ?? DEFAULT_HOURS, r),
    };
  });
}
