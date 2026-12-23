import { beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.DATA_DIR = "./data-test-auth";
  process.env.SUPABASE_URL = "https://proj.supabase.co";
  process.env.SUPABASE_JWT_SECRET = "test-jwt-secret-at-least-32-characters";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role";
  require("node:fs").rmSync("./data-test-auth", { recursive: true, force: true });
});

import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { auth } from "../src/auth/routes.js";
import { verifyAccessToken } from "../src/auth/supabase.js";
import { drainJobs } from "../src/jobs/worker.js";
import { api } from "../src/routes.js";
import { store } from "../src/store.js";
import type { Offer } from "../src/types.js";

// No-op for the file store; runs migrations when DATABASE_URL is set.
beforeAll(() => store.init());

/** Supabase's admin API, and the public keys it publishes. */
const deleted: string[] = [];
let adminDown = false;
let publicJwk: Record<string, unknown>;
const signing = await generateKeyPair("ES256");

beforeAll(async () => {
  publicJwk = { ...(await exportJWK(signing.publicKey)), kid: "k1", alg: "ES256" };
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith("/.well-known/jwks.json")) return Response.json({ keys: [publicJwk] });
    if (url.includes("/auth/v1/admin/users/")) {
      if (adminDown) return Response.json({ msg: "down" }, { status: 500 });
      const id = url.split("/").pop()!;
      if (init?.method === "DELETE") deleted.push(id);
      return Response.json({ id });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
});

type Opts = { secret?: string; aud?: string; iss?: string; exp?: string };
const token = (claims: Record<string, unknown>, opts: Opts = {}) =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(opts.iss ?? "https://proj.supabase.co/auth/v1")
    .setAudience(opts.aud ?? "authenticated")
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? "10m")
    .sign(new TextEncoder().encode(opts.secret ?? "test-jwt-secret-at-least-32-characters"));

const signIn = (sub: string, extra: Record<string, unknown> = {}) =>
  token({ sub, email: `${sub}@example.com`, app_metadata: { providers: ["apple"] }, user_metadata: {}, ...extra });

const bearer = (t: string) => ({ authorization: `Bearer ${t}` });
const json = (body: unknown, t?: string) => ({
  method: "POST",
  headers: { "content-type": "application/json", ...(t ? bearer(t) : {}) },
  body: JSON.stringify(body),
});
const me = async (t: string) => (await auth.request("/v1/me", { headers: bearer(t) })).json();

const deal = (id: string): Offer => ({
  id, title: `Deal ${id}`, description: null, storeName: "Shop", storeAddress: null, category: "groceries", discountText: "10% OFF",
  discountPercent: 10, price: null, originalPrice: null, currencyCode: null, promoCode: null, conditions: null, validUntil: null,
  sourceUrl: "https://example.com", sourceType: "website", imageUrl: null, sourceAccount: null, hours: null, lat: null, lng: null,
  distanceKm: null, tags: [], foundAt: "2026-12-01T00:00:00.000Z", score: 1,
});

describe("Supabase tokens", () => {
  it("creates the account on first use and fills in what it learns later", async () => {
    const first = await me(await token({ sub: "sb-001", app_metadata: { providers: ["email"] } }));
    expect(first).toMatchObject({ authId: "sb-001", email: null, name: null, providers: ["email"] });
    const later = await me(await signIn("sb-001", { user_metadata: { full_name: "Nimal Perera" }, app_metadata: { providers: ["email", "apple"] } }));
    expect(later.id).toBe(first.id);
    expect(later).toMatchObject({ name: "Nimal Perera", email: "sb-001@example.com", providers: ["email", "apple"] });
  });

  it("rejects tokens it shouldn't trust", async () => {
    const status = async (t: string) => (await auth.request("/v1/me", { headers: bearer(t) })).status;
    expect(await status(await token({ sub: "x" }, { secret: "someone-elses-secret-that-is-long-enough" }))).toBe(401);
    expect(await status(await token({ sub: "x" }, { aud: "anon" }))).toBe(401);
    expect(await status(await token({ sub: "x" }, { iss: "https://evil.supabase.co/auth/v1" }))).toBe(401);
    expect(await status(await token({ sub: "x" }, { exp: "-5m" }))).toBe(401);
    expect(await status(await token({ sub: "x", is_anonymous: true }))).toBe(401);
    expect(await status("nonsense")).toBe(401);
    expect((await auth.request("/v1/me")).status).toBe(401);
    // The laptop bypass is off once Supabase is configured.
    expect((await auth.request("/v1/me", { headers: { "x-dev-user-id": "me" } })).status).toBe(401);
  });

  it("accepts key-pair signed tokens using the project's published keys", async () => {
    const t = await new SignJWT({ sub: "sb-es" }).setProtectedHeader({ alg: "ES256", kid: "k1" })
      .setIssuer("https://proj.supabase.co/auth/v1").setAudience("authenticated").setExpirationTime("5m").sign(signing.privateKey);
    expect((await verifyAccessToken(t))?.sub).toBe("sb-es");
  });
});

describe("sync", () => {
  const put = (t: string, body: unknown) => auth.request("/v1/me/data", { ...json(body, t), method: "PUT" });

  it("merges what a phone had before signing in", async () => {
    const t = await signIn("sb-200");
    const phoneA = {
      watchlist: [{ id: "1", kind: "store", label: "Keells" }],
      saved: [{ offer: deal("o1"), savedAt: "2026-12-01T10:00:00.000Z" }],
      used: [{ offerId: "o9", title: "Pizza", saved: 500, currencyCode: "LKR", at: "2026-12-02T10:00:00.000Z" }],
      prefs: { radiusKm: 2, interests: ["cafes"], expiryReminders: true },
    };
    const first = await (await auth.request("/v1/me/merge", json(phoneA, t))).json();
    expect(first.prefs.radiusKm).toBe(2);

    // A second phone signs in to the same account with some overlap.
    const phoneB = {
      watchlist: [{ id: "x", kind: "store", label: "keells " }, { id: "2", kind: "product", label: "Milk powder" }],
      saved: [{ offer: deal("o1"), savedAt: "2026-12-01T10:00:00.000Z" }, { offer: deal("o2"), savedAt: "2026-12-03T10:00:00.000Z" }],
      prefs: { radiusKm: 20, interests: ["fuel"], expiryReminders: false },
    };
    const merged = await (await auth.request("/v1/me/merge", json(phoneB, t))).json();
    expect(merged.watchlist.map((w: { label: string }) => w.label)).toEqual(["Keells", "Milk powder"]);
    expect(merged.saved.map((s: { offer: Offer }) => s.offer.id)).toEqual(["o2", "o1"]);
    expect(merged.used).toHaveLength(1);
    expect(merged.prefs.radiusKm).toBe(2); // the account's preferences win
  });

  it("is last-writer-wins per field", async () => {
    const t = await signIn("sb-201");
    const w1 = [{ id: "1", kind: "brand", label: "Nike" }];
    const r1 = await (await put(t, { watchlist: w1, changedAt: { watchlist: "2026-12-10T10:00:00.000Z" } })).json();
    expect(r1.accepted).toEqual(["watchlist"]);

    // An older edit from a phone that was offline loses...
    const stale = await (await put(t, { watchlist: [], changedAt: { watchlist: "2026-12-09T10:00:00.000Z" } })).json();
    expect(stale.accepted).toEqual([]);
    expect(stale.watchlist).toEqual(w1);

    // ...a newer one wins, and other fields are untouched.
    const prefs = { radiusKm: 10, interests: ["groceries"], expiryReminders: true };
    const r2 = await (await put(t, { watchlist: [], prefs, changedAt: { watchlist: "2026-12-11T10:00:00.000Z", prefs: "2026-12-11T10:00:00.000Z" } })).json();
    expect(r2.accepted.sort()).toEqual(["prefs", "watchlist"]);
    expect(r2.watchlist).toEqual([]);
    expect(r2.prefs).toEqual(prefs);

    // A field sent without a time is ignored; bad data is refused.
    expect((await (await put(t, { saved: [], changedAt: {} })).json()).accepted).toEqual([]);
    expect((await put(t, { watchlist: [{ kind: "nope" }], changedAt: { watchlist: "2026-12-12T10:00:00.000Z" } })).status).toBe(400);
    expect((await put("pinch_wrong", { changedAt: {} })).status).toBe(401);
  });

  it("drives a signed-in phone's alerts from the account's watchlist", async () => {
    const t = await signIn("sb-202");
    const user = await me(t);
    await put(t, { watchlist: [{ id: "1", kind: "category", label: "Groceries", category: "groceries" }], changedAt: { watchlist: new Date().toISOString() } });
    const loc = { lat: 6.9271, lng: 79.8612, countryCode: "LK" };
    const reg = await api.request("/v1/devices/phone-202", { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${t}` }, body: JSON.stringify({ location: loc, interests: ["groceries"] }) });
    expect(reg.status).toBe(200);
    expect((await store.getDevice("phone-202"))?.userId).toBe(user.id);

    const { checkDevice } = await import("../src/jobs/hunter.js");
    const alerts = await checkDevice((await store.getDevice("phone-202"))!);
    expect(alerts.length).toBeGreaterThan(0);

    // Registering without a token (signed out) unlinks the phone.
    await api.request("/v1/devices/phone-202", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({}) });
    expect((await store.getDevice("phone-202"))?.userId).toBeNull();
  });
});

describe("account deletion", () => {
  it("deletes the Supabase user and everything synced, and stays deleted", async () => {
    const t = await signIn("0b9c6a1e-3f2d-4c8a-9a54-2d9f1c7e8b03");
    const user = await me(t);
    expect((await auth.request("/api/account", { method: "DELETE" })).status).toBe(401);

    // If Supabase can't be reached nothing is lost.
    adminDown = true;
    expect((await auth.request("/api/account", { method: "DELETE", headers: bearer(t) })).status).toBe(502);
    expect(await store.getUser(user.id)).toBeDefined();
    adminDown = false;

    expect((await auth.request("/api/account", { method: "DELETE", headers: bearer(t) })).status).toBe(200);
    expect(deleted).toEqual(["0b9c6a1e-3f2d-4c8a-9a54-2d9f1c7e8b03"]);
    expect(await store.getUser(user.id)).toBeUndefined();
    // The same token, still unexpired, must not bring the account back.
    expect((await auth.request("/v1/me", { headers: bearer(t) })).status).toBe(401);
  });
});
