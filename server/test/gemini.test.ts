import { describe, expect, it } from "vitest";
import { IntentSchema } from "../src/types.js";
import { extractJson, retryDelayMs, toGeminiSchema } from "../src/ai/gemini.js";
import { validOffers } from "../src/ai/discover.js";

const offer = {
  title: "2-for-1 pizzas", description: null, store_name: "Napoli", store_address: null, category: "restaurants",
  discount_text: "BOGO", discount_percent: 50, price: 2400, original_price: 4800, currency: "LKR", promo_code: null,
  conditions: null, valid_until: "2026-12-31", source_url: "https://napoli.lk/offers", source_type: "website",
  image_url: null, latitude: 6.9, longitude: 79.86, tags: ["pizza"], instagram_username: "napoli", facebook_page: null,
};

describe("gemini helpers", () => {
  it("emits a JSON schema Gemini accepts", () => {
    const s = toGeminiSchema(IntentSchema);
    expect(s.$schema).toBeUndefined();
    expect(s.type).toBe("object");
    expect(JSON.stringify(s)).toContain('"maxPrice"');
  });

  it("finds JSON in chatty or fenced answers", () => {
    expect(extractJson('Here you go:\n```json\n{"offers":[]}\n```')).toEqual({ offers: [] });
    expect(extractJson('Sure! {"a":1} hope that helps')).toEqual({ a: 1 });
    expect(extractJson("no json here")).toBeNull();
  });

  it("reads Gemini's retry hints", () => {
    expect(retryDelayMs('Quota exceeded. Please retry in 23.4s.')).toBe(23400);
    expect(retryDelayMs('"retryDelay": "7s"')).toBe(7000);
    expect(retryDelayMs("nothing")).toBeNull();
  });

  it("keeps good offers, drops bad ones, and backs links with search results", () => {
    const out = validOffers(
      { offers: [offer, { ...offer, title: 5 }, { ...offer, source_url: "napoli.lk", image_url: "not a url" }] },
      [{ uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc" }],
    );
    expect(out).toHaveLength(2);
    expect(out[1].source_url).toContain("grounding-api-redirect");
    expect(out[1].image_url).toBeNull();
    expect(validOffers(null, [])).toEqual([]);
  });
});
