/**
 * Card-only deals. Shops and shoppers write bank names loosely ("HNB credit card",
 * "Commercial Bank", "commercial"), so compare on the distinctive words only.
 * The app has the same rule in app/src/lib/cards.ts.
 */
export const cardKey = (name: string) =>
  name.toLowerCase().replace(/\b(bank|plc|credit|debit|cards?)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

export function usesCard(offer: { cards?: string[] }, mine: string[] | undefined): boolean {
  if (!offer.cards?.length || !mine?.length) return false;
  const have = new Set(mine.map(cardKey).filter(Boolean));
  return offer.cards.some((c) => have.has(cardKey(c)));
}
