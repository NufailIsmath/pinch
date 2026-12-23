import { describe, expect, it } from "vitest";
import { cardKey, usesCard } from "../src/lib/cards.js";

describe("card-only deals", () => {
  it("matches banks however they're written", () => {
    expect(cardKey("Commercial Bank Credit Cards")).toBe("commercial");
    expect(usesCard({ cards: ["HNB Debit Card"] }, ["HNB"])).toBe(true);
    expect(usesCard({ cards: ["Sampath Bank"] }, ["HNB"])).toBe(false);
    expect(usesCard({ cards: [] }, ["HNB"])).toBe(false);
    expect(usesCard({}, ["HNB"])).toBe(false);
    expect(usesCard({ cards: ["Bank"] }, ["Card"])).toBe(false); // nothing distinctive to match
  });
});
