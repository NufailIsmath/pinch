import type { Offer } from './types';

/** In-memory cache so detail screens open instantly from any list. */
const cache = new Map<string, Offer>();
export const rememberOffers = (offers: Offer[]) => offers.forEach((o) => cache.set(o.id, o));
export const cachedOffer = (id: string) => cache.get(id);
