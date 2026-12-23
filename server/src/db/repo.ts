import type { Job, EventCount, OfferEvent, AuthProvider, Category, Community, Report, ReportReason, Vote, Device, Geo, Offer, SocialAccount, User, UserData } from "../types.js";

export type ScanEntry = { offers: Offer[]; fetchedAt: number };

export type NewUser = { authId: string; providers: AuthProvider[]; email: string | null; name: string | null };

export type ProfilePatch = {
  email?: string | null;
  name?: string | null;
  providers?: AuthProvider[];
  appleRefresh?: string | null;
};

/**
 * Everything the server keeps. Two implementations:
 * - MemoryRepo: a JSON file on disk, zero setup (the default).
 * - PgRepo: Postgres + PostGIS, used when DATABASE_URL is set.
 */
export interface Repo {
  readonly kind: "memory" | "postgres";
  init(): Promise<void>;
  close(): Promise<void>;

  // Devices
  getDevice(id: string): Promise<Device | undefined>;
  upsertDevice(id: string, patch: Partial<Omit<Device, "id">>): Promise<Device>;
  allDevices(): Promise<Device[]>;
  deleteDevice(id: string): Promise<void>;
  devicesForUser(userId: string): Promise<Device[]>;

  // Web discovery results, cached per ~5 km cell and category
  getScan(cell: string, category: Category): Promise<ScanEntry | undefined>;
  setScan(cell: string, category: Category, offers: Offer[]): Promise<void>;
  findOffer(id: string): Promise<Offer | undefined>;

  // Social accounts and the offers read from their posts
  getSocial(id: string): Promise<SocialAccount | undefined>;
  allSocial(): Promise<SocialAccount[]>;
  putSocial(acc: SocialAccount): Promise<SocialAccount>;
  patchSocial(id: string, patch: Partial<SocialAccount>): Promise<SocialAccount | undefined>;
  removeSocial(id: string): Promise<void>;
  /** Live social offers of a category within radiusKm of a point (not expired). */
  socialOffersNear(geo: Geo, category: Category, radiusKm: number): Promise<Offer[]>;

  // "Still on?" feedback: one answer per voter per offer, the latest counts.
  // `net` is the hashed network it came from: signed-out answers count once per network.
  vote(offerId: string, voter: string, vote: Vote, net?: string | null): Promise<void>;
  community(offerIds: string[]): Promise<Map<string, Community>>;

  // Reports and moderation. A deal reported by REPORTS_TO_HIDE different people is hidden
  // until a moderator decides; the moderator's decision always wins.
  report(offerId: string, voter: string, reason: ReportReason, note: string | null, net?: string | null): Promise<void>;
  reports(): Promise<Report[]>;
  moderate(offerId: string, hidden: boolean): Promise<void>;
  hiddenOffers(offerIds: string[]): Promise<Set<string>>;

  // What shoppers did with deals. Counted once per actor, deal and day.
  addEvent(e: OfferEvent): Promise<void>;
  /** Counts for one shop (see storeKey) from `since` (YYYY-MM-DD) on. */
  storeEvents(store: string, since: string): Promise<EventCount[]>;

  // Shared links keep a copy of the offer, so they work after it leaves the cache
  putShare(offer: Offer): Promise<void>;
  getShare(offerId: string): Promise<Offer | undefined>;

  // Accounts
  findByAuthId(authId: string): Promise<User | undefined>;
  getUser(id: string): Promise<User | undefined>;
  /** Returns the existing account if another request created it first. */
  createUser(input: NewUser): Promise<User>;
  /** Fill in profile fields without overwriting what's known. */
  updateProfile(id: string, patch: ProfilePatch): Promise<User | undefined>;
  setUserData(id: string, data: Partial<UserData>): Promise<User | undefined>;
  /** Set what a billing event says, unless a newer event already did. */
  setPro(authId: string, proUntil: string | null, eventAt: number): Promise<void>;
  /** Removes the account and everything synced, and remembers that it was deleted. */
  deleteUser(id: string): Promise<void>;
  isDeleted(authId: string): Promise<boolean>;

  // State shared by every API copy
  /** Add `by` to a counter that resets `ttlMs` after it starts; returns the new value. by 0 just reads. */
  count(key: string, ttlMs: number, by?: number): Promise<number>;
  putTemp(key: string, value: unknown, ttlMs: number): Promise<void>;
  takeTemp<T>(key: string): Promise<T | undefined>;

  // Work queued for the worker
  /** A job with the same key is not queued twice; if it is running, it runs once more afterwards. */
  enqueue(job: Job): Promise<void>;
  /** Searches go last; `noScans` keeps a worker lane free of them. */
  claimJob(opts?: { noScans?: boolean }): Promise<Job | undefined>;
  finishJob(key: string, ok: boolean): Promise<void>;
}

export const emptyUserData = (): UserData => ({ watchlist: [], saved: [], used: [], prefs: null, changedAt: {} });

export const newDevice = (id: string): Device => ({
  id,
  userId: null,
  pushToken: null,
  location: null,
  radiusKm: 5,
  interests: [],
  watchlist: [],
  alerts: [],
  notifiedOfferIds: [],
  updatedAt: new Date().toISOString(),
});

export const isExpiredOffer = (o: Pick<Offer, "validUntil">) =>
  o.validUntil != null && Date.parse(`${o.validUntil}T23:59:59`) < Date.now();

/**
 * Who an answer counts for. Signed-in people count once per account. Signed-out phones
 * count once per network, so new device ids on the same Wi-Fi or mobile connection add nothing.
 * Kept in step with the SQL in pg.ts.
 */
export const countsAs = (voter: string, net: string | null | undefined) =>
  voter.startsWith("user:") || !net ? voter : `net:${net}`;

export const REPORTS_TO_HIDE = 3;
