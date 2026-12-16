import { describe, expect, it } from "vitest";
import { fromFacebookHours, normaliseHours } from "../src/lib/hours.js";
import { demoOffers } from "../src/sources/demo.js";
import { normalise } from "../src/sources/offers.js";

describe("opening hours", () => {
  it("cleans up common formats", () => {
    expect(normaliseHours(["9am-10pm", "09:00 - 22:00", "9.00 to 22.00", "11-3, 6pm-11pm", "Closed", "24 hours", "18:00-02:00"])).toEqual([
      "09:00-22:00", "09:00-22:00", "09:00-22:00", "11:00-03:00,18:00-23:00", "closed", "00:00-24:00", "18:00-02:00",
    ]);
  });

  it("rejects anything it can't trust", () => {
    expect(normaliseHours(["09:00-22:00"])).toBeNull(); // not 7 days
    expect(normaliseHours(Array(7).fill("whenever"))).toBeNull();
    expect(normaliseHours(Array(7).fill("closed"))).toBeNull();
    expect(normaliseHours(null)).toBeNull();
    expect(normaliseHours([...Array(6).fill("09:00-17:00"), "13pm-2pm"])).toBeNull();
  });

  it("reads Facebook Page hours", () => {
    const h = fromFacebookHours({ mon_1_open: "09:00", mon_1_close: "13:00", mon_2_open: "15:00", mon_2_close: "21:00", sat_1_open: "10:00", sat_1_close: "16:00" });
    expect(h).toEqual(["09:00-13:00,15:00-21:00", "closed", "closed", "closed", "closed", "10:00-16:00", "closed"]);
    expect(fromFacebookHours({})).toBeNull();
  });
});

describe("demo offers", () => {
  const colombo = { lat: 6.93, lng: 79.85, countryCode: "LK" };

  it("never shows dollars outside the US", () => {
    for (const cat of ["groceries", "cafes", "fuel", "entertainment", "electronics"] as const) {
      for (const o of demoOffers(colombo, cat, 5)) {
        expect(`${o.title} ${o.discount_text}`).not.toMatch(/\$|¢|\{/);
      }
    }
    const cafe = demoOffers(colombo, "cafes", 5).find((o) => o.store_name === "Bean There Café")!;
    expect(cafe.discount_text.replace(/\s/g, " ")).toBe("ONLY Rs 1,500");
    const fuel = demoOffers(colombo, "fuel", 5)[0];
    expect(fuel.discount_text.replace(/\s/g, " ")).toBe("Rs 24/L OFF");
    const us = demoOffers({ lat: 40.7, lng: -74, countryCode: "US" }, "cafes", 5).find((o) => o.store_name === "Bean There Café")!;
    expect(us.discount_text).toBe("ONLY $5");
  });

  it("comes with opening hours", () => {
    const o = normalise(demoOffers(colombo, "restaurants", 5)[0], colombo);
    expect(o.hours).toHaveLength(7);
  });
});
