// Mirrors server/src/types.ts
export const CATEGORIES = [
  'restaurants', 'groceries', 'cafes', 'fashion', 'electronics', 'beauty',
  'pharmacy', 'fuel', 'entertainment', 'home', 'travel', 'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

export type SourceType = 'website' | 'instagram' | 'facebook' | 'tiktok' | 'x' | 'deal_site' | 'flyer' | 'app' | 'other';

export type Geo = { lat: number; lng: number; city?: string; region?: string; country?: string; countryCode?: string; currency?: string; timezone?: string };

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
  currency: string | null;
  promoCode: string | null;
  conditions: string | null;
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
};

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
