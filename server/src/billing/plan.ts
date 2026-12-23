import { config } from "../config.js";
import { store } from "../store.js";
import type { User } from "../types.js";

/**
 * Basic vs Pinch Pro. Limits apply only once billing is set up: without a way
 * to buy Pro, a limit would be a dead end.
 */
export const billingEnabled = () => Boolean(config.revenuecat.webhookSecret);

export const LIMITS = { aiSearchesPerDay: 5, savedDeals: 5, watches: 1 } as const;

/** Guests are also capped per network, because a new device id costs nothing. */
const GUEST_SEARCHES_PER_NETWORK = 40;

export const isPro = (user: User | undefined, now = Date.now()) => Boolean(user?.proUntil && Date.parse(user.proUntil) > now);

export const unlimited = (user: User | undefined) => !billingEnabled() || isPro(user);

/** The day in Sri Lanka, where the quota resets at midnight. */
const day = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const TWO_DAYS = 48 * 3_600_000;

export const searchesUsed = (who: string) => store.count(`search:${day()}:${who}`, TWO_DAYS, 0);

/** Count one AI search. False when today's free ones are used up. */
export async function takeSearch(who: string, net?: string | null): Promise<boolean> {
  if (!billingEnabled()) return true;
  if (net && (await store.count(`search:${day()}:net:${net}`, TWO_DAYS)) > GUEST_SEARCHES_PER_NETWORK) return false;
  return (await store.count(`search:${day()}:${who}`, TWO_DAYS)) <= LIMITS.aiSearchesPerDay;
}

/** A list may keep what it already has, but not grow past the Basic limit. */
export const allowedLength = (user: User | undefined, current: number, limit: number) => (unlimited(user) ? Infinity : Math.max(limit, current));
