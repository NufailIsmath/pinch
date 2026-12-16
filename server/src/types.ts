import { z } from "zod";

export const CATEGORIES = [
  "restaurants",
  "groceries",
  "cafes",
  "fashion",
  "electronics",
  "beauty",
  "pharmacy",
  "fuel",
  "entertainment",
  "home",
  "travel",
  "other",
] as const;
export const CategorySchema = z.enum(CATEGORIES);
export type Category = z.infer<typeof CategorySchema>;

export const SOURCE_TYPES = [
  "website",
  "instagram",
  "facebook",
  "tiktok",
  "x",
  "deal_site",
  "flyer",
  "app",
  "other",
] as const;
export const SourceTypeSchema = z.enum(SOURCE_TYPES);
export type SourceType = z.infer<typeof SourceTypeSchema>;

export const GeoSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  city: z.string().max(120).optional(),
  region: z.string().max(120).optional(),
  country: z.string().max(120).optional(),
  countryCode: z.string().regex(/^[A-Za-z]{2}$/).optional(),
  currency: z.string().regex(/^[A-Za-z]{3}$/).optional(),
  timezone: z.string().max(64).optional(),
});
export type Geo = z.infer<typeof GeoSchema>;

/** A single promotion, normalised from any source. */
export const OfferSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  storeName: z.string(),
  storeAddress: z.string().nullable(),
  category: CategorySchema,
  discountText: z.string(),
  discountPercent: z.number().nullable(),
  price: z.number().nullable(),
  originalPrice: z.number().nullable(),
  currency: z.string().nullable(),
  promoCode: z.string().nullable(),
  conditions: z.string().nullable(),
  validUntil: z.string().nullable(), // ISO date (YYYY-MM-DD)
  sourceUrl: z.string(),
  sourceType: SourceTypeSchema,
  imageUrl: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  distanceKm: z.number().nullable(),
  tags: z.array(z.string()),
  foundAt: z.string(), // ISO timestamp
  score: z.number(),
});
export type Offer = z.infer<typeof OfferSchema>;

/** What the user is asking for, parsed from free text or voice. */
export const IntentSchema = z.object({
  categories: z.array(CategorySchema),
  keywords: z.array(z.string()),
  radiusKm: z.number(),
  maxPrice: z.number().nullable(),
  minDiscountPercent: z.number().nullable(),
  when: z.enum(["now", "today", "this_week", "any"]),
  reply: z.string(),
});
export type Intent = z.infer<typeof IntentSchema>;

export const WatchItemSchema = z.object({
  id: z.string(),
  kind: z.enum(["store", "brand", "product", "category"]),
  label: z.string().min(1).max(80),
  category: CategorySchema.optional(),
});
export type WatchItem = z.infer<typeof WatchItemSchema>;

export type Alert = {
  id: string;
  watchItemId: string;
  offerId: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
};

export type Device = {
  id: string;
  pushToken: string | null;
  location: Geo | null;
  radiusKm: number;
  interests: Category[];
  watchlist: WatchItem[];
  alerts: Alert[];
  notifiedOfferIds: string[];
  updatedAt: string;
};
