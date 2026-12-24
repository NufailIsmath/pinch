import { beforeAll, describe, expect, it } from "vitest";
import { heuristicIntent } from "../src/ai/intent.js";
import { demoOffers } from "../src/sources/demo.js";
import { applyIntent, daysLeft, normalise } from "../src/sources/offers.js";
import { watchMatches } from "../src/jobs/hunter.js";
import { distanceKm } from "../src/lib/geo.js";
import { countryCode, localCurrency } from "../src/lib/currency.js";
import { store } from "../src/store.js";

// No-op for the file store; runs migrations when DATABASE_URL is set.
beforeAll(() => store.init());

const colombo = { lat: 6.9271, lng: 79.8612, city: "Colombo", country: "Sri Lanka" };

describe("heuristic intent", () => {
  it("understands a spoken grocery request", () => {
    const i = heuristicIntent("hey I am looking to buy some groceries get me places with offers", 5);
    expect(i.categories).toContain("groceries");
    expect(i.radiusKm).toBe(5);
  });
  it("picks up distance, discount and urgency", () => {
    const i = heuristicIntent("hungry, pizza within 2 km at least 30% off right now", 5);
    expect(i.categories).toContain("restaurants");
    expect(i.keywords).toContain("pizza");
    expect(i.radiusKm).toBe(2);
    expect(i.minDiscountPercent).toBe(30);
    expect(i.when).toBe("now");
  });
});

describe("offers pipeline", () => {
  const offers = demoOffers(colombo, "restaurants", 5).map((r) => normalise(r, colombo));

  it("generates offers inside the radius with distances", () => {
    expect(offers.length).toBeGreaterThan(3);
    for (const o of offers) {
      expect(o.distanceKm).not.toBeNull();
      expect(o.distanceKm!).toBeLessThanOrEqual(5);
      expect(daysLeft(o)).toBeGreaterThanOrEqual(0);
    }
  });

  it("is deterministic per area", () => {
    const again = demoOffers(colombo, "restaurants", 5).map((r) => normalise(r, colombo));
    expect(again.map((o) => o.id)).toEqual(offers.map((o) => o.id));
  });

  it("boosts keyword matches to the top", () => {
    const ranked = applyIntent(offers, { ...heuristicIntent("pizza", 5), keywords: ["pizza"] });
    expect(ranked[0].title.toLowerCase()).toContain("pizza");
  });

  it("matches watchlist items", () => {
    const pizza = offers.find((o) => /pizza/i.test(o.title))!;
    expect(watchMatches({ id: "1", kind: "product", label: "pizza" }, pizza)).toBe(true);
    expect(watchMatches({ id: "2", kind: "store", label: pizza.storeName.split(" ")[0] }, pizza)).toBe(true);
    expect(watchMatches({ id: "3", kind: "category", label: "groceries", category: "groceries" }, pizza)).toBe(false);
  });
});

describe("geo", () => {
  it("computes haversine distance", () => {
    expect(distanceKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111.2, 0);
  });
});

describe("local currency", () => {
  it("resolves from country code, name, or explicit value", () => {
    expect(localCurrency({ countryCode: "lk" })).toBe("LKR");
    expect(localCurrency({ country: "United Kingdom" })).toBe("GBP");
    expect(localCurrency({ country: "Germany" })).toBe("EUR");
    expect(localCurrency({ currency: "jpy", countryCode: "US" })).toBe("JPY");
    expect(localCurrency({})).toBeNull();
    expect(countryCode({ country: "Sri Lanka" })).toBe("LK");
  });

  it("prices demo offers in the local currency", () => {
    const priced = demoOffers({ lat: 6.93, lng: 79.85, countryCode: "LK" }, "restaurants", 5).filter((o) => o.price != null);
    expect(priced.length).toBeGreaterThan(0);
    for (const o of priced) expect(o.currency).toBe("LKR");
    expect(priced[0].price!).toBeGreaterThan(100);
  });

  it("reads price caps written with any currency", () => {
    expect(heuristicIntent("pizza under rs 1500", 5).maxPrice).toBe(1500);
    expect(heuristicIntent("lunch under £8", 5).maxPrice).toBe(8);
    expect(heuristicIntent("dinner under $20", 5).maxPrice).toBe(20);
  });
});

describe("watching a category by name", () => {
  it("matches the whole category, whichever kind it was added as", async () => {
    const { watchMatches } = await import("../src/jobs/hunter.js");
    const o = { category: "groceries", title: "Fresh milk", storeName: "Keells", tags: [], description: null } as never;
    expect(watchMatches({ id: "w", kind: "product", label: "Groceries" }, o)).toBe(true);
    expect(watchMatches({ id: "w", kind: "product", label: "pizza" }, o)).toBe(false);
  });
});
