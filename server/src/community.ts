import { store } from "./store.js";
import type { Community, Offer } from "./types.js";

/**
 * "Still on?" answers from shoppers who went to the store.
 * - Recently confirmed deals rank a little higher and say so in the app.
 * - Deals that two or more people say have ended (with nobody confirming since)
 *   drop out of the feed, the assistant and watchlist alerts.
 */

const CONFIRMED_FOR_MS = 48 * 3_600_000;
export const ENDED_THRESHOLD = 2;

export function endedByCommunity(c: Community | null | undefined): boolean {
  if (!c || c.ended < ENDED_THRESHOLD || !c.lastEndedAt) return false;
  return !c.lastValidAt || c.lastEndedAt > c.lastValidAt;
}

export function confirmedRecently(c: Community | null | undefined, now = Date.now()): boolean {
  if (!c?.lastValidAt) return false;
  if (c.lastEndedAt && c.lastEndedAt > c.lastValidAt) return false;
  return now - Date.parse(c.lastValidAt) < CONFIRMED_FOR_MS;
}

/** Attach answers, drop ended deals, nudge confirmed ones up. */
export async function withCommunity(offers: Offer[], opts: { keepEnded?: boolean } = {}): Promise<Offer[]> {
  if (!offers.length) return offers;
  // Reported or moderated away: gone everywhere, offer page and share links included.
  const hidden = await store.hiddenOffers(offers.map((o) => o.id)).catch(() => new Set<string>());
  if (hidden.size) offers = offers.filter((o) => !hidden.has(o.id));
  const map = await store.community(offers.map((o) => o.id)).catch(() => new Map<string, Community>());
  if (!map.size) return offers;
  return offers
    .map((o) => {
      const c = map.get(o.id) ?? null;
      if (!c) return o;
      return { ...o, community: c, score: confirmedRecently(c) ? Math.round((o.score + 6) * 10) / 10 : o.score };
    })
    .filter((o) => opts.keepEnded || !endedByCommunity(o.community));
}
