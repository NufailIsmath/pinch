import { beforeAll, describe, expect, it } from "vitest";
import { drainJobs } from "../src/jobs/worker.js";
import { api } from "../src/routes.js";
import { store } from "../src/store.js";

// No-op for the file store; runs migrations when DATABASE_URL is set.
beforeAll(() => store.init());

const loc = { lat: 6.9271, lng: 79.8612, city: "Colombo", country: "Sri Lanka" };

describe("api (demo mode)", () => {
  it("answers an assistant request with offers", async () => {
    const res = await api.request("/v1/assistant", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "I'm looking to buy some groceries", location: loc }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.intent.categories).toContain("groceries");
    expect(body.offers.length).toBeGreaterThan(0);
    expect(body.offers.every((o: { category: string }) => o.category === "groceries")).toBe(true);
  });

  it("serves a ranked feed", async () => {
    const res = await api.request(`/v1/feed?lat=${loc.lat}&lng=${loc.lng}&categories=restaurants,cafes&radiusKm=5`);
    const body = await res.json();
    expect(body.offers.length).toBeGreaterThan(0);
    const scores = body.offers.map((o: { score: number }) => o.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });

  it("creates watchlist alerts", async () => {
    await api.request("/v1/devices/dev-1", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ location: loc, interests: ["restaurants"] }),
    });
    await api.request("/v1/devices/dev-1/watchlist", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify([{ kind: "product", label: "pizza" }]),
    });
    await drainJobs();
    const alerts = await (await api.request("/v1/devices/dev-1/alerts")).json();
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts[0].title).toMatch(/at /);
  });

  it("rejects bad input", async () => {
    const res = await api.request("/v1/assistant", { method: "POST", body: "{}" });
    expect(res.status).toBe(400);
  });
});
