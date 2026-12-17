import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.DATA_DIR = "./data-test-auth";
  process.env.APPLE_BUNDLE_IDS = "io.codinglegends.pinch";
  process.env.GOOGLE_CLIENT_IDS = "web-client.apps.googleusercontent.com,ios-client.apps.googleusercontent.com";
  require("node:fs").rmSync("./data-test-auth", { recursive: true, force: true });
});

import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { auth } from "../src/auth/routes.js";
import { setKeySource } from "../src/auth/verify.js";
import { api } from "../src/routes.js";
import { store } from "../src/store.js";
import type { Offer } from "../src/types.js";

// No-op for the file store; runs migrations when DATABASE_URL is set.
beforeAll(() => store.init());

let key: CryptoKey;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  key = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256" };
  setKeySource("apple", createLocalJWKSet({ keys: [jwk] }));
  setKeySource("google", createLocalJWKSet({ keys: [jwk] }));
});

const token = (claims: Record<string, unknown>, opts: { iss: string; aud: string; exp?: string }) =>
  new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(opts.iss).setAudience(opts.aud).setIssuedAt().setExpirationTime(opts.exp ?? "10m").sign(key);

const json = (body: unknown, bearer?: string) => ({
  method: "POST",
  headers: { "content-type": "application/json", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
  body: JSON.stringify(body),
});

async function nonce() {
  return (await (await auth.request("/v1/auth/nonce")).json()).nonce as string;
}

async function appleSignIn(sub: string, extra: Record<string, unknown> = {}, bearer?: string) {
  const n = await nonce();
  const idToken = await token({ sub, nonce: sha(n), email: `${sub}@privaterelay.appleid.com`, email_verified: "true" }, { iss: "https://appleid.apple.com", aud: "io.codinglegends.pinch" });
  return auth.request("/v1/auth/apple", json({ idToken, nonce: n, ...extra }, bearer));
}

const deal = (id: string): Offer => ({
  id, title: `Deal ${id}`, description: null, storeName: "Shop", storeAddress: null, category: "groceries", discountText: "10% OFF",
  discountPercent: 10, price: null, originalPrice: null, currency: null, promoCode: null, conditions: null, validUntil: null,
  sourceUrl: "https://example.com", sourceType: "website", imageUrl: null, sourceAccount: null, hours: null, lat: null, lng: null,
  distanceKm: null, tags: [], foundAt: "2026-12-01T00:00:00.000Z", score: 1,
});

describe("sign in", () => {
  it("reports which providers are set up", async () => {
    expect(await (await auth.request("/v1/auth/config")).json()).toEqual({ apple: true, google: true, storage: store.kind });
  });

  it("signs in with Apple, once per person", async () => {
    const res = await appleSignIn("apple-001", { name: "Nimal Perera" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.token).toMatch(/^pinch_/);
    expect(body.isNew).toBe(true);
    expect(body.user).toMatchObject({ name: "Nimal Perera", email: "apple-001@privaterelay.appleid.com", providers: ["apple"] });

    // Second sign-in: same account; Apple sends no name this time and the old one is kept.
    const again = await (await appleSignIn("apple-001")).json();
    expect(again.isNew).toBe(false);
    expect(again.user.id).toBe(body.user.id);
    expect(again.user.name).toBe("Nimal Perera");

    const me = await auth.request("/v1/me", { headers: { authorization: `Bearer ${again.token}` } });
    expect((await me.json()).id).toBe(body.user.id);
  });

  it("rejects bad Apple tokens", async () => {
    const n = await nonce();
    const good = { sub: "apple-002", nonce: sha(n) };
    const wrongAud = await token(good, { iss: "https://appleid.apple.com", aud: "com.someone.else" });
    expect((await auth.request("/v1/auth/apple", json({ idToken: wrongAud, nonce: n }))).status).toBe(401);
    const wrongIss = await token(good, { iss: "https://evil.example", aud: "io.codinglegends.pinch" });
    expect((await auth.request("/v1/auth/apple", json({ idToken: wrongIss, nonce: n }))).status).toBe(401);
    const expired = await token(good, { iss: "https://appleid.apple.com", aud: "io.codinglegends.pinch", exp: "-5m" });
    expect((await auth.request("/v1/auth/apple", json({ idToken: expired, nonce: n }))).status).toBe(401);
    const valid = await token(good, { iss: "https://appleid.apple.com", aud: "io.codinglegends.pinch" });
    // Replayed with another (or a forged) nonce.
    expect((await auth.request("/v1/auth/apple", json({ idToken: valid, nonce: await nonce() }))).status).toBe(401);
    expect((await auth.request("/v1/auth/apple", json({ idToken: valid, nonce: n.replace(/.$/, "x") }))).status).toBe(401);
    expect((await auth.request("/v1/auth/apple", json({ idToken: valid }))).status).toBe(401);
    expect((await auth.request("/v1/auth/apple", json({ idToken: valid, nonce: n }))).status).toBe(200);
  });

  it("signs in with Google from any of the app's client ids", async () => {
    const idToken = await token({ sub: "g-100", email: "Kasun@Gmail.com", email_verified: true }, { iss: "https://accounts.google.com", aud: "ios-client.apps.googleusercontent.com" });
    const body = await (await auth.request("/v1/auth/google", json({ idToken }))).json();
    expect(body.user).toMatchObject({ email: "kasun@gmail.com", providers: ["google"] });
    const other = await token({ sub: "g-100" }, { iss: "https://accounts.google.com", aud: "someone-elses-client" });
    expect((await auth.request("/v1/auth/google", json({ idToken: other }))).status).toBe(401);
  });

  it("ignores unverified emails", async () => {
    const idToken = await token({ sub: "g-101", email: "boss@bank.com", email_verified: false }, { iss: "accounts.google.com", aud: "web-client.apps.googleusercontent.com" });
    expect((await (await auth.request("/v1/auth/google", json({ idToken }))).json()).user.email).toBeNull();
  });

  it("links Google to an account already signed in with Apple", async () => {
    const apple = await (await appleSignIn("apple-003")).json();
    const idToken = await token({ sub: "g-103" }, { iss: "https://accounts.google.com", aud: "web-client.apps.googleusercontent.com" });
    const linked = await (await auth.request("/v1/auth/google", json({ idToken }, apple.token))).json();
    expect(linked.user.id).toBe(apple.user.id);
    expect(linked.user.providers).toEqual(["apple", "google"]);
  });

  it("signs out", async () => {
    const { token: t } = await (await appleSignIn("apple-004")).json();
    await auth.request("/v1/auth/signout", json({}, t));
    expect((await auth.request("/v1/me", { headers: { authorization: `Bearer ${t}` } })).status).toBe(401);
    expect((await auth.request("/v1/me")).status).toBe(401);
  });
});

describe("sync", () => {
  const put = (t: string, body: unknown) => auth.request("/v1/me/data", { ...json(body, t), method: "PUT" });

  it("merges what a phone had before signing in", async () => {
    const { token: t } = await (await appleSignIn("apple-200")).json();
    const phoneA = {
      watchlist: [{ id: "1", kind: "store", label: "Keells" }],
      saved: [{ offer: deal("o1"), savedAt: "2026-12-01T10:00:00.000Z" }],
      used: [{ offerId: "o9", title: "Pizza", saved: 500, currency: "LKR", at: "2026-12-02T10:00:00.000Z" }],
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
    const { token: t } = await (await appleSignIn("apple-201")).json();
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
    const { token: t, user } = await (await appleSignIn("apple-202")).json();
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

  it("deletes the account and everything synced", async () => {
    const { token: t, user } = await (await appleSignIn("apple-203")).json();
    expect((await auth.request("/v1/me", { method: "DELETE", headers: { authorization: `Bearer ${t}` } })).status).toBe(200);
    expect(await store.getUser(user.id)).toBeUndefined();
    expect((await auth.request("/v1/me", { headers: { authorization: `Bearer ${t}` } })).status).toBe(401);
    // Signing in again starts a fresh account.
    expect((await (await appleSignIn("apple-203")).json()).isNew).toBe(true);
  });
});
