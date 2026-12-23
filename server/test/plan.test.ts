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
import type { Offer } from "../src/types.js";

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

  it("does not grow a Basic account past the limits", async () => {
    const h = { "x-dev-user-id": "basic" };
    const saved = Array.from({ length: 6 }, (_, i) => ({ savedAt: "2026-12-01T00:00:00.000Z", offer: offer(`s${i}`) }));
    const at = new Date().toISOString();
    const res = await (await send(auth, "/v1/me/data", "PUT", { saved, prefs: { radiusKm: 5, interests: [], expiryReminders: true, cards: ["HNB"] }, changedAt: { saved: at, prefs: at } }, h)).json();
    expect(res.limited).toEqual(["saved"]);
    expect(res.saved).toEqual([]);
    expect(res.prefs.cards).toEqual(["HNB"]); // using cards is what Pro unlocks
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

describe("flash deals", () => {
  it("reach Pro first and everyone else an hour later, in the phone's language", async () => {
    const { checkDevice, isFlash } = await import("../src/jobs/hunter.js");
    const soon = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);
    expect(isFlash({ ...offer("x"), validUntil: soon } as Offer)).toBe(true);
    expect(isFlash({ ...offer("x"), validUntil: "2099-01-01" } as Offer)).toBe(false);
    expect(isFlash(offer("x") as Offer)).toBe(false);

    const flash = { ...offer("flash-1"), validUntil: soon, foundAt: new Date().toISOString(), lat: loc.lat, lng: loc.lng } as Offer;
    const { cellKey } = await import("../src/lib/geo.js");
    await store.setScan(cellKey(loc), "groceries", [flash]);
    const watching = { location: loc, interests: ["groceries" as const], watchlist: [{ id: "w", kind: "store" as const, label: "Shop" }], lang: "si" as const };

    const basic = await store.upsertDevice("flash-basic", watching);
    expect(await checkDevice(basic)).toEqual([]);

    await me("flash-pro");
    const user = await me("flash-pro");
    await store.setPro(user.authId, new Date(Date.now() + 86_400_000).toISOString(), 1);
    const pro = await store.upsertDevice("flash-pro-phone", { ...watching, userId: user.id });
    await store.setUserData(user.id, { watchlist: watching.watchlist });
    const alerts = await checkDevice(pro);
    expect(alerts.map((a) => a.offerId)).toContain("flash-1");
    expect(alerts.find((a) => a.offerId === "flash-1")!.title).toBe("Shop හි 10% OFF");

    // An hour on, Basic gets it too.
    vi.setSystemTime(Date.now() + 3_700_000);
    const later = await checkDevice((await store.getDevice("flash-basic"))!);
    expect(later.map((a) => a.offerId)).toContain("flash-1");
    vi.useRealTimers();
  });
});

describe("what a review found", () => {
  it("never drops the account's own saved deals when a phone merges over the limit", async () => {
    const save = (id: string, savedAt: string) => ({ offer: offer(id), savedAt });
    const merge = (saved: unknown[]) => send(auth, "/v1/me/merge", "POST", { saved }, { "x-dev-user-id": "merger" });
    await merge([1, 2, 3, 4, 5].map((n) => save(`old-${n}`, "2026-01-01T00:00:00.000Z")));
    const data = (await (await merge([save("new-1", "2026-06-01T00:00:00.000Z")])).json()) as { saved: { offer: { id: string } }[] };
    expect(data.saved.map((s) => s.offer.id).sort()).toEqual(["old-1", "old-2", "old-3", "old-4", "old-5"]);
  });

  it("gives a restored purchase back after the account was deleted", async () => {
    const h = { "x-dev-user-id": "leaver" };
    const old = (await me("leaver")).authId as string;
    const until = new Date(Date.now() + 30 * 86_400_000).toISOString();
    await store.setPro(old, until, 1);
    expect((await send(auth, "/api/account", "DELETE", undefined, h)).status).toBe(200);
    const next = (await me("comeback")).authId as string;
    await hook({ type: "TRANSFER", event_timestamp_ms: Date.now(), transferred_from: [old], transferred_to: [next] });
    expect((await me("comeback"), await plan({ "x-dev-user-id": "comeback" })).pro).toBe(true);
  });

  it("runs searches after everything else and keeps one lane clear of them", async () => {
    while (await store.claimJob());
    await store.enqueue({ key: "scan:z", kind: "scan", payload: {} });
    await store.enqueue({ key: "device:z", kind: "device", payload: {} });
    expect((await store.claimJob())?.key).toBe("device:z");
    expect(await store.claimJob({ noScans: true })).toBeUndefined();
    expect((await store.claimJob())?.key).toBe("scan:z");
  });
});
