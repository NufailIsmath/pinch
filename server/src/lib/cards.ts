/**
 * Card-only deals. Shops and shoppers write bank names loosely ("HNB credit card",
 * "Commercial Bank", "commercial"), so compare on the distinctive words only.
 * The app has the same rule in app/src/lib/cards.ts.
 */
/** Normalised ids for the banks and cards shops name, with the ways they get written. */
const BANKS: Record<string, string[]> = {
  commercial_bank: ["commercial", "combank", "com"],
  sampath: ["sampath"],
  hnb: ["hnb", "hatton national"],
  boc: ["boc", "of ceylon", "ceylon"],
  peoples_bank: ["people s", "peoples"],
  ndb: ["ndb", "national development"],
  dfcc: ["dfcc"],
  seylan: ["seylan"],
  nations_trust: ["nations trust", "ntb"],
  ntb_amex: ["ntb amex", "nations trust amex", "nations trust american express", "amex", "american express"],
  pan_asia: ["pan asia"],
  hsbc: ["hsbc"],
};
const ID_OF = new Map(Object.entries(BANKS).flatMap(([id, names]) => [id.replace(/_/g, " "), ...names].map((n) => [n, id] as const)));

/** "HNB Credit Card" -> "hnb". Banks not on the list keep their distinctive words. */
export const cardKey = (name: string) => {
  const words = name.toLowerCase().replace(/\b(bank|plc|credit|debit|cards?)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
  return ID_OF.get(words) ?? words.replace(/ /g, "_");
};

export function usesCard(offer: { cards?: string[] }, mine: string[] | undefined): boolean {
  if (!offer.cards?.length || !mine?.length) return false;
  const have = new Set(mine.map(cardKey).filter(Boolean));
  return offer.cards.some((c) => have.has(cardKey(c)));
}
