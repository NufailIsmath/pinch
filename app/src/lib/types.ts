// Mirrors server/src/types.ts
export const CATEGORIES = [
  'restaurants', 'groceries', 'cafes', 'fashion', 'electronics', 'beauty',
  'pharmacy', 'fuel', 'entertainment', 'home', 'travel', 'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

export type SourceType = 'website' | 'instagram' | 'facebook' | 'tiktok' | 'x' | 'deal_site' | 'flyer' | 'app' | 'other';

export type Geo = { lat: number; lng: number; city?: string; region?: string; country?: string; countryCode?: string; currency?: string; timezone?: string; /** Picked from the area list rather than GPS. */ manual?: boolean };

export type Offer = {
  id: string;
  title: string;
  description: string | null;
  storeName: string;
  storeAddress: string | null;
  category: Category;
  discountText: string;
  discountPercent: number | null;
  price: number | null;
  originalPrice: number | null;
  currencyCode: string | null;
  promoCode: string | null;
  conditions: string | null;
  /** Banks or cards the deal is limited to. */
  cards?: string[];
  validUntil: string | null;
  sourceUrl: string;
  sourceType: SourceType;
  imageUrl: string | null;
  /** Account that posted it, e.g. "@napolislice", when read straight from Instagram / Facebook. */
  sourceAccount?: string | null;
  /** Opening hours, Monday first: "HH:MM-HH:MM[,…]" or "closed". */
  hours?: string[] | null;
  lat: number | null;
  lng: number | null;
  distanceKm: number | null;
  tags: string[];
  foundAt: string;
  score: number;
  /** "Still on?" answers from shoppers. */
  community?: Community | null;
};

export type Community = { valid: number; ended: number; lastValidAt: string | null; lastEndedAt: string | null };
export type Vote = 'valid' | 'ended';

export type Intent = {
  categories: Category[];
  keywords: string[];
  radiusKm: number;
  maxPrice: number | null;
  minDiscountPercent: number | null;
  when: 'now' | 'today' | 'this_week' | 'any';
  reply: string;
};

export type WatchKind = 'store' | 'brand' | 'product' | 'category';
export type WatchItem = { id: string; kind: WatchKind; label: string; category?: Category };

export type Alert = {
  id: string;
  watchItemId: string;
  offerId: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
};

/* ---------- Accounts & sync ---------- */

export type Saved = { offer: Offer; savedAt: string; reminderId?: string };
export type Used = { offerId: string; title: string; saved: number; currencyCode: string | null; at: string };
export type Prefs = { radiusKm: number; interests: Category[]; expiryReminders: boolean; cards?: string[] };

export const SYNC_FIELDS = ['watchlist', 'saved', 'used', 'prefs'] as const;
export type SyncField = (typeof SYNC_FIELDS)[number];

/** What the server keeps for a signed-in user. */
export type AccountData = {
  watchlist: WatchItem[];
  saved: Omit<Saved, 'reminderId'>[];
  used: Used[];
  prefs: Prefs | null;
  changedAt: Partial<Record<SyncField, string>>;
};

export type AuthProvider = 'apple' | 'google' | 'email';

export type Account = { id: string; authId: string; email: string | null; name: string | null; providers: AuthProvider[]; createdAt: string };

export type ReportReason = 'wrong' | 'ended' | 'scam' | 'offensive' | 'other';
