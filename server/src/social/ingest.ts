import { config, socialEnabled } from "../config.js";
import { distanceKm } from "../lib/geo.js";
import { normalise } from "../sources/offers.js";
import { store } from "../store.js";
import type { Category, Geo, Offer, SocialAccount, SocialPlatform } from "../types.js";
import { candidatePosts, extractOffers } from "./extract.js";
import { GraphError, isThrottled } from "./graph.js";
import { appToken, facebookPagePosts, instagramByUsername, instagramOwnMedia, type SocialPost } from "./platforms.js";
import { unseal } from "./secrets.js";

export const accountId = (platform: SocialPlatform, handle: string) =>
  `${platform}:${handle.replace(/^@/, "").toLowerCase()}`;

const isExpired = (o: Offer) => o.validUntil != null && Date.parse(`${o.validUntil}T23:59:59`) < Date.now();

export type FollowInput = {
  platform: SocialPlatform;
  handle: string;
  name: string;
  category?: Category | null;
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
  hours?: string[] | null;
  origin: SocialAccount["origin"];
  token?: string | null; // sealed
  igUserId?: string | null;
  ownerUserId?: string | null;
};

const ORIGIN_RANK = { discovered: 0, manual: 1, connected: 2 } as const;

/** Start following an account, or enrich one already followed. Never downgrades a connected account. */
export function follow(input: FollowInput): SocialAccount {
  // Usernames on both networks are case-insensitive.
  const handle = input.handle.replace(/^@/, "").trim().toLowerCase();
  const id = accountId(input.platform, handle);
  const cur = store.getSocial(id);
  if (cur) {
    const upgrade = ORIGIN_RANK[input.origin] >= ORIGIN_RANK[cur.origin];
    return store.patchSocial(id, {
      name: upgrade ? input.name : cur.name,
      category: cur.category ?? input.category ?? null,
      lat: cur.lat ?? input.lat ?? null,
      lng: cur.lng ?? input.lng ?? null,
      address: cur.address ?? input.address ?? null,
      hours: input.hours ?? cur.hours ?? null,
      ...(upgrade
        ? {
            origin: input.origin,
            token: input.token ?? cur.token,
            igUserId: input.igUserId ?? cur.igUserId,
            ownerUserId: input.ownerUserId ?? cur.ownerUserId,
          }
        : {}),
      ...(upgrade && input.token ? { status: "active" as const, lastError: null, lastPolledAt: null } : {}),
    })!;
  }
  return store.putSocial({
    id,
    platform: input.platform,
    handle,
    name: input.name,
    category: input.category ?? null,
    lat: input.lat ?? null,
    lng: input.lng ?? null,
    address: input.address ?? null,
    hours: input.hours ?? null,
    origin: input.origin,
    token: input.token ?? null,
    igUserId: input.igUserId ?? null,
    ownerUserId: input.ownerUserId ?? null,
    status: "active",
    lastError: null,
    lastPolledAt: null,
    seenPostIds: [],
    offers: [],
    addedAt: new Date().toISOString(),
  });
}

/** How (and whether) Pinch can read this account right now. */
export function readerFor(acc: SocialAccount): ((limit: number) => Promise<SocialPost[]>) | null {
  const token = acc.token ? unseal(acc.token) : null;
  if (acc.platform === "instagram") {
    if (token && acc.igUserId) return (n) => instagramOwnMedia(acc.igUserId!, token, n);
    if (socialEnabled.discovery) return async (n) => (await instagramByUsername(acc.handle, n)).posts;
    return null;
  }
  if (token) return (n) => facebookPagePosts(acc.handle, token, n);
  if (config.meta.ppca && socialEnabled.connect) return (n) => facebookPagePosts(acc.handle, appToken(), n);
  return null;
}

/** Fetch new posts for one account, extract offers, store them. Returns the new offers. */
export async function pollAccount(acc: SocialAccount): Promise<Offer[]> {
  const read = readerFor(acc);
  if (!read) {
    store.patchSocial(acc.id, { status: "needs_connection", lastPolledAt: Date.now() });
    return [];
  }
  let posts: SocialPost[];
  try {
    posts = await read(12);
  } catch (err) {
    const e = err instanceof GraphError ? err : null;
    const status: SocialAccount["status"] =
      e?.kind === "auth" ? "needs_connection" : e?.kind === "not_found" || e?.kind === "permission" ? "unavailable" : acc.status;
    store.patchSocial(acc.id, { status, lastError: (err as Error).message.slice(0, 200), lastPolledAt: Date.now() });
    if (!e || e.kind === "other") console.warn(`[social] ${acc.id}:`, (err as Error).message);
    return [];
  }

  const seen = new Set(acc.seenPostIds);
  const fresh = candidatePosts(posts, seen);
  const origin: Geo = { lat: acc.lat ?? 0, lng: acc.lng ?? 0 };
  const label = acc.platform === "instagram" ? `@${acc.handle}` : acc.name;
  const found = (await extractOffers(acc, fresh)).map((r) => normalise(r, origin, label));

  const byId = new Map<string, Offer>();
  for (const o of [...found, ...acc.offers]) if (!byId.has(o.id) && !isExpired(o)) byId.set(o.id, o);
  store.patchSocial(acc.id, {
    status: "active",
    lastError: null,
    lastPolledAt: Date.now(),
    // Remember every post we looked at, so each one costs one extraction at most.
    seenPostIds: [...posts.map((p) => p.id), ...acc.seenPostIds].filter((v, i, a) => a.indexOf(v) === i).slice(0, 300),
    offers: [...byId.values()].slice(0, 30),
  });
  return found;
}

const due = (a: SocialAccount, now: number) =>
  a.status === "active" && (a.lastPolledAt == null || now - a.lastPolledAt >= config.meta.pollMinutes * 60_000);

const near = (a: SocialAccount, geo: Geo, radiusKm: number) =>
  a.lat != null && a.lng != null && distanceKm(geo, { lat: a.lat, lng: a.lng }) <= radiusKm * 1.25;

/** Poll accounts that are due. Optionally only those near a point. */
export async function pollDue(opts: { geo?: Geo; radiusKm?: number; limit?: number } = {}): Promise<number> {
  const now = Date.now();
  const queue = store
    .allSocial()
    .filter((a) => due(a, now) && (!opts.geo || near(a, opts.geo, opts.radiusKm ?? 5)))
    // Connected businesses first, then the longest-unpolled.
    .sort((a, b) => ORIGIN_RANK[b.origin] - ORIGIN_RANK[a.origin] || (a.lastPolledAt ?? 0) - (b.lastPolledAt ?? 0))
    .slice(0, opts.limit ?? 60);
  let done = 0;
  const worker = async () => {
    while (queue.length && !isThrottled()) {
      const acc = queue.shift()!;
      await pollAccount(store.getSocial(acc.id) ?? acc).catch((e) => console.warn("[social]", e));
      done++;
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return done;
}

/** Live social offers around a point, for the feed. */
export function socialOffersNear(geo: Geo, category: Category, radiusKm: number): Offer[] {
  const out: Offer[] = [];
  for (const a of store.allSocial()) {
    if (!a.offers.length) continue;
    for (const o of a.offers) {
      if (o.category !== category || isExpired(o) || o.lat == null || o.lng == null) continue;
      if (distanceKm(geo, { lat: o.lat, lng: o.lng }) <= radiusKm * 1.25) out.push(o);
    }
  }
  return out;
}

/** Strip secrets before an account leaves the server. */
export const publicAccount = ({ token, seenPostIds, offers, ...rest }: SocialAccount) => ({
  ...rest,
  connected: token != null,
  offerCount: offers.length,
});
