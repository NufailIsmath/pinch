import type { Offer } from './types';

/**
 * Card-only deals. Shops write bank names loosely ("HNB credit card", "Commercial"),
 * so compare on the distinctive words only. The server has the same rule in server/src/lib/cards.ts.
 */
/** Normalised ids for the banks and cards shops name, with the ways they get written. */
const BANK_IDS: Record<string, string[]> = {
  commercial_bank: ['commercial', 'combank', 'com'],
  sampath: ['sampath'],
  hnb: ['hnb', 'hatton national'],
  boc: ['boc', 'of ceylon', 'ceylon'],
  peoples_bank: ['people s', 'peoples'],
  ndb: ['ndb', 'national development'],
  dfcc: ['dfcc'],
  seylan: ['seylan'],
  nations_trust: ['nations trust', 'ntb'],
  ntb_amex: ['ntb amex', 'nations trust amex', 'nations trust american express', 'amex', 'american express'],
  pan_asia: ['pan asia'],
  hsbc: ['hsbc'],
};
const ID_OF = new Map(Object.entries(BANK_IDS).flatMap(([id, names]) => [id.replace(/_/g, ' '), ...names].map((n) => [n, id] as const)));

/** "HNB Credit Card" -> "hnb". Banks not on the list keep their distinctive words. */
export const cardKey = (name: string) => {
  const words = name.toLowerCase().replace(/\b(bank|plc|credit|debit|cards?)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  return ID_OF.get(words) ?? words.replace(/ /g, '_');
};

export function usesCard(offer: Pick<Offer, 'cards'>, mine: string[]): boolean {
  if (!offer.cards?.length || !mine.length) return false;
  const have = new Set(mine.map(cardKey).filter(Boolean));
  return offer.cards.some((c) => have.has(cardKey(c)));
}

const BY_COUNTRY: Record<string, string[]> = {
  LK: ['Commercial Bank', 'Sampath', 'HNB', 'BOC', "People's Bank", 'NDB', 'DFCC', 'Seylan', 'Nations Trust', 'NTB Amex', 'HSBC', 'Pan Asia'],
  IN: ['HDFC', 'ICICI', 'SBI', 'Axis', 'Kotak'],
};

/** Banks to offer as choices where the shopper is, plus any already picked. */
export function cardChoices(countryCode: string | undefined, mine: string[]): string[] {
  const list = BY_COUNTRY[countryCode?.toUpperCase() ?? ''] ?? ['Visa', 'Mastercard', 'American Express'];
  return [...list, ...mine.filter((m) => !list.some((l) => cardKey(l) === cardKey(m)))];
}
