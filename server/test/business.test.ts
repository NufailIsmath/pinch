import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.DATA_DIR = "./data-test-business";
  process.env.ADMIN_TOKEN = "admin-secret";
  require("node:fs").rmSync("./data-test-business", { recursive: true, force: true });
});

import { business } from "../src/business/routes.js";
import { api } from "../src/routes.js";
import { share } from "../src/share/routes.js";
import { store } from "../src/store.js";
import type { Offer, StoreStats } from "../src/types.js";

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  business.request(path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

describe("business dashboard", () => {
  it("counts each phone once a day and shows a shop only its own numbers", async () => {
    await store.init();
    const feed = await (await api.request("/v1/feed?lat=6.9271&lng=79.8612&countryCode=LK&categories=restaurants")).json();
    const [a, b] = feed.offers as Offer[];
    expect((await post(`/v1/offers/${a!.id}/event`, { kind: "buy", deviceId: "device-1" })).status).toBe(400);
    expect((await post("/v1/offers/missing-offer/event", { kind: "view", deviceId: "device-1" })).status).toBe(404);
    for (const [kind, deviceId] of [["view", "device-1"], ["view", "device-1"], ["view", "device-2"], ["save", "device-1"], ["directions", "device-2"]]) {
      expect((await post(`/v1/offers/${a!.id}/event`, { kind, deviceId })).status).toBe(200);
    }
    await post(`/v1/offers/${b!.id}/event`, { kind: "view", deviceId: "device-1" });

    expect((await post("/v1/admin/business-link", { store: a!.storeName })).status).toBe(401);
    const { url } = await (await post("/v1/admin/business-link", { store: a!.storeName }, { authorization: "Bearer admin-secret" })).json();
    const q = new URLSearchParams(new URL(url).hash.slice(1));
    const stats = (name: string, key: string) => business.request(`/v1/business/stats?store=${encodeURIComponent(name)}`, { headers: { authorization: `Bearer ${key}` } });

    const s = (await (await stats(q.get("store")!, q.get("key")!)).json()) as StoreStats;
    expect(s.totals).toEqual({ view: 2, save: 1, directions: 1 });
    expect(s.days).toHaveLength(30);
    expect(s.days.at(-1)).toMatchObject({ view: 2 });
    expect(s.deals).toEqual([{ offerId: a!.id, title: a!.title, view: 2, save: 1, directions: 1 }]);

    expect((await stats(b!.storeName, q.get("key")!)).status).toBe(401); // another shop's numbers
    expect((await stats(a!.storeName, "wrong")).status).toBe(401);
    expect((await business.request("/business/dashboard")).status).toBe(200);

    // A shared link opened in a browser counts once; the app drawing its preview doesn't.
    await share.request(`/v1/offers/${a!.id}/share`, { method: "POST" });
    const open = (ua: string) => share.request(`/o/${a!.id}`, { headers: { "user-agent": ua, "x-forwarded-for": "203.0.113.9" } }, { incoming: { socket: { remoteAddress: "203.0.113.9" } } });
    for (const ua of ["WhatsApp/2.23 A", "facebookexternalhit/1.1", "Mozilla/5.0", "Mozilla/5.0"]) expect((await open(ua)).status).toBe(200);
    expect(((await (await stats(q.get("store")!, q.get("key")!)).json()) as StoreStats).totals.view).toBe(3);
  });
});
