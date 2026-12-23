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

/** What shoppers who went there said about an offer. */
export const CommunitySchema = z.object({
  valid: z.number(),
  ended: z.number(),
  lastValidAt: z.string().nullable(),
  lastEndedAt: z.string().nullable(),
});
export type Community = z.infer<typeof CommunitySchema>;

export const VOTES = ["valid", "ended"] as const;
export type Vote = (typeof VOTES)[number];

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
  currencyCode: z.string().nullable(),
  promoCode: z.string().nullable(),
  conditions: z.string().nullable(),
  /** Banks or cards the deal is limited to, e.g. ["HNB"]. Empty or absent: anyone can use it. */
  cards: z.array(z.string()).optional(),
  /** The same banks as normalised ids: "hnb", "commercial_bank"… */
  cardIds: z.array(z.string()).optional(),
  validUntil: z.string().nullable(), // ISO date (YYYY-MM-DD)
  sourceUrl: z.string(),
  sourceType: SourceTypeSchema,
  imageUrl: z.string().nullable(),
  /** Social account the offer was posted by, e.g. "@napolislice" (null for web finds). */
  sourceAccount: z.string().nullable().default(null),
  /** Opening hours, Monday first: "HH:MM-HH:MM[,…]" or "closed". Null when unknown. */
  hours: z.array(z.string()).nullable().default(null),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  distanceKm: z.number().nullable(),
  tags: z.array(z.string()),
  foundAt: z.string(), // ISO timestamp
  score: z.number(),
  /** "Still on?" answers from shoppers; absent when nobody has answered. */
  community: CommunitySchema.nullable().optional(),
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
  /** Signed-in owner; their synced watchlist then drives this device's alerts. */
  userId?: string | null;
  pushToken: string | null;
  location: Geo | null;
  radiusKm: number;
  interests: Category[];
  watchlist: WatchItem[];
  alerts: Alert[];
  notifiedOfferIds: string[];
  /** Set for WhatsApp chats: when they last wrote (for the 24h window) and a question awaiting their location. */
  whatsapp?: { lastInboundAt: string; pendingText?: string | null; cards?: string[]; lang?: "en" | "si" | "ta" } | null;
  /** The app's language on this phone, for push alerts. */
  lang?: "en" | "si" | "ta" | null;
  updatedAt: string;
};

export type SocialPlatform = "instagram" | "facebook";

/** An Instagram account or Facebook Page Pinch follows for offers. */
export type SocialAccount = {
  id: string; // `${platform}:${handle}`
  platform: SocialPlatform;
  /** Instagram username, or Facebook Page id. */
  handle: string;
  name: string;
  category: Category | null;
  lat: number | null;
  lng: number | null;
  address: string | null;
  /** From the Facebook Page, when it lists them. */
  hours?: string[] | null;
  /** How Pinch learned about it. */
  origin: "discovered" | "connected" | "manual";
  /** Encrypted page access token when the business connected its account. */
  token: string | null;
  /** Instagram user id (connected accounts read their own media by id). */
  igUserId: string | null;
  /** Facebook user who connected it (for deauthorize / data deletion). */
  ownerUserId: string | null;
  status: "active" | "unavailable" | "needs_connection";
  lastError: string | null;
  lastPolledAt: number | null;
  seenPostIds: string[];
  offers: Offer[];
  addedAt: string;
};

/** A deal the user saved, synced between their phones. */
export const SavedSchema = z.object({ offer: OfferSchema, savedAt: z.string() });
export type Saved = z.infer<typeof SavedSchema>;

/** A deal the user marked as used (for the "you saved" total). */
export const UsedSchema = z.object({
  offerId: z.string(),
  title: z.string().max(300),
  saved: z.number().min(0),
  currencyCode: z.string().nullable(),
  at: z.string(),
});
export type Used = z.infer<typeof UsedSchema>;

export const PrefsSchema = z.object({
  radiusKm: z.number().min(0.5).max(50),
  interests: z.array(CategorySchema).max(12),
  expiryReminders: z.boolean(),
  /** Banks whose cards the shopper holds, for card-only deals. */
  cards: z.array(z.string().max(60)).max(20).optional(),
});
export type Prefs = z.infer<typeof PrefsSchema>;

export const SYNC_FIELDS = ["watchlist", "saved", "used", "prefs"] as const;
export type SyncField = (typeof SYNC_FIELDS)[number];

/** Everything that follows a signed-in user from phone to phone. */
export type UserData = {
  watchlist: WatchItem[];
  saved: Saved[];
  used: Used[];
  prefs: Prefs | null;
  /** When each field last changed (ISO), for last-writer-wins sync. */
  changedAt: Partial<Record<SyncField, string>>;
};

export type AuthProvider = "apple" | "google" | "email";

export type User = {
  id: string;
  /** The Supabase Auth user id. */
  authId: string;
  providers: AuthProvider[];
  /** Pinch Pro lasts until then. */
  proUntil: string | null;
  /** When the billing event behind proUntil happened, so late webhooks are ignored. */
  billingEventAt: number;
  email: string | null;
  name: string | null;
  /** Sealed Apple refresh token; never sent to the app. */
  appleRefresh?: string | null;
  createdAt: string;
} & UserData;

export const REPORT_REASONS = ["wrong", "ended", "scam", "offensive", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export type Report = { offerId: string; reasons: ReportReason[]; reporters: number; notes: string[]; lastAt: string; hidden: boolean };

export const EVENTS = ["view", "save", "directions"] as const;
export type EventKind = (typeof EVENTS)[number];
export type OfferEvent = { offerId: string; kind: EventKind; actor: string; day: string; store: string; title: string };
export type EventCount = { offerId: string; title: string; kind: EventKind; day: string; n: number };
type Counts = Record<EventKind, number>;
export type StoreStats = { totals: Counts; days: (Counts & { day: string })[]; deals: (Counts & { offerId: string; title: string })[] };

export type Job = { key: string; kind: "scan" | "device" | "whatsapp" | "poll"; payload: unknown; group?: string | null; runAt?: number };
