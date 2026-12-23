import { beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.DATA_DIR = "./data-test-plan";
  process.env.NODE_ENV = "development";
  process.env.REVENUECAT_WEBHOOK_SECRET = "hook-secret";
  require("node:fs").rmSync("./data-test-plan", { recursive: true, force: true });
});

import { auth } from "../src/auth/routes.js";
import { billing } from "../src/billing/routes.js";
import { api } from "../src/routes.js";
import { store } from "../src/store.js";

beforeAll(() => store.init());

const loc = { lat: 6.9271, lng: 79.8612, countryCode: "LK" };
const send = (app: { request: typeof api.request }, path: string, method: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(path, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });

const ask = (deviceId: string, headers: Record<string, string> = {}) => send(api, "/v1/assistant", "POST", { text: "pizza deals", location: loc, deviceId }, headers);
const me = async (id: string) => (await auth.request("/v1/me", { headers: { "x-dev-user-id": id } })).json();
const plan = async (headers: Record<string, string>) => (await billing.request("/v1/plan", { headers })).json();
const hook = (event: Record<string, unknown>, secret = "hook-secret") => send(billing, "/v1/webhooks/revenuecat", "POST", { event }, { authorization: secret });

describe("Basic limits", () => {
  it("allows five AI searches a day, then asks for Pro", async () => {
    for (let i = 0; i < 5; i++) expect((await ask("guest-device-1")).status).toBe(200);
    const sixth = await ask("guest-device-1");
    expect(sixth.status).toBe(402);
    expect(await sixth.json()).toMatchObject({ code: "search_limit" });
    expect((await ask("guest-device-2")).status).toBe(200);
    expect(await plan({ "x-device-id": "guest-device-1" })).toMatchObject({ billing: true, pro: false, searchesLeft: 0 });
  });

  it("allows one watch", async () => {
    await send(api, "/v1/devices/watch-device", "PUT", { location: loc });
    const item = (label: string) => ({ kind: "brand", label });
    expect((await send(api, "/v1/devices/watch-device/watchlist", "PUT", [item("Keells")])).status).toBe(200);
    expect((await send(api, "/v1/devices/watch-device/watchlist", "PUT", [item("Keells"), item("Cargills")])).status).toBe(402);
    expect((await store.getDevice("watch-device"))?.watchlist).toHaveLength(1);
  });

  it("does not grow a Basic account past the limits, and keeps bank cards for Pro", async () => {
    const h = { "x-dev-user-id": "basic" };
    const saved = Array.from({ length: 6 }, (_, i) => ({ savedAt: "2026-12-01T00:00:00.000Z", offer: offer(`s${i}`) }));
    const at = new Date().toISOString();
    const res = await (await send(auth, "/v1/me/data", "PUT", { saved, prefs: { radiusKm: 5, interests: [], expiryReminders: true, cards: ["HNB"] }, changedAt: { saved: at, prefs: at } }, h)).json();
    expect(res.limited).toEqual(["saved"]);
    expect(res.saved).toEqual([]);
    expect(res.prefs.cards).toEqual([]);
    const merged = await (await send(auth, "/v1/me/merge", "POST", { saved }, h)).json();
    expect(merged.saved).toHaveLength(5);
  });
});

describe("Pinch Pro", () => {
  it("is switched on and off by RevenueCat", async () => {
    const h = { "x-dev-user-id": "buyer" };
    const user = await me("buyer");
    const event = { type: "INITIAL_PURCHASE", app_user_id: user.authId, entitlement_ids: ["pro"], event_timestamp_ms: 1000, expiration_at_ms: Date.now() + 86_400_000 };
    expect((await hook(event, "wrong")).status).toBe(401);
    expect((await hook({ ...event, entitlement_ids: ["other"] })).status).toBe(200);
    expect((await plan(h)).pro).toBe(false);

    expect((await hook(event)).status).toBe(200);
    expect(await plan(h)).toMatchObject({ pro: true, limits: null, searchesLeft: null });
    for (let i = 0; i < 8; i++) expect((await ask("buyer-device", h)).status).toBe(200);

    // Restoring on another account moves it there.
    const other = await me("second");
    await hook({ type: "TRANSFER", transferred_from: [user.authId], transferred_to: [other.authId], event_timestamp_ms: 1500 });
    expect((await plan(h)).pro).toBe(false);
    expect((await plan({ "x-dev-user-id": "second" })).pro).toBe(true);
    await hook({ type: "TRANSFER", transferred_from: [other.authId], transferred_to: [user.authId], event_timestamp_ms: 1600 });

    // A cancellation keeps access until the paid period ends.
    await hook({ ...event, type: "CANCELLATION", event_timestamp_ms: 2000 });
    expect((await plan(h)).pro).toBe(true);
    await hook({ ...event, type: "EXPIRATION", event_timestamp_ms: 3000, expiration_at_ms: Date.now() - 1000 });
    expect((await plan(h)).pro).toBe(false);
    // An older event delivered late changes nothing.
    await hook(event);
    expect((await plan(h)).pro).toBe(false);
  });
});

function offer(id: string) {
  return {
    id, title: id, description: null, storeName: "Shop", storeAddress: null, category: "groceries", discountText: "10% OFF",
    discountPercent: 10, price: null, originalPrice: null, currencyCode: null, promoCode: null, conditions: null, validUntil: null,
    sourceUrl: "https://example.com", sourceType: "website", imageUrl: null, sourceAccount: null, hours: null, lat: null, lng: null,
    distanceKm: null, tags: [], foundAt: "2026-12-01T00:00:00.000Z", score: 1,
  };
}
