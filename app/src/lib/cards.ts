import type { Offer } from './types';

/**
 * Card-only deals. Shops write bank names loosely ("HNB credit card", "Commercial"),
 * so compare on the distinctive words only. The server has the same rule in server/src/lib/cards.ts.
 */
export const cardKey = (name: string) =>
  name.toLowerCase().replace(/\b(bank|plc|credit|debit|cards?)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

export function usesCard(offer: Pick<Offer, 'cards'>, mine: string[]): boolean {
  if (!offer.cards?.length || !mine.length) return false;
  const have = new Set(mine.map(cardKey).filter(Boolean));
  return offer.cards.some((c) => have.has(cardKey(c)));
}

const BANKS: Record<string, string[]> = {
  LK: ['Commercial Bank', 'Sampath', 'HNB', 'BOC', "People's Bank", 'NDB', 'DFCC', 'Seylan', 'Nations Trust', 'Pan Asia'],
  IN: ['HDFC', 'ICICI', 'SBI', 'Axis', 'Kotak'],
};

/** Banks to offer as choices where the shopper is, plus any already picked. */
export function cardChoices(countryCode: string | undefined, mine: string[]): string[] {
  const list = BANKS[countryCode?.toUpperCase() ?? ''] ?? ['Visa', 'Mastercard', 'American Express'];
  return [...list, ...mine.filter((m) => !list.some((l) => cardKey(l) === cardKey(m)))];
}
