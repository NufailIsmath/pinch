import { createHmac } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.DATA_DIR = "./data-test-social";
  process.env.META_APP_ID = "123";
  process.env.META_APP_SECRET = "app-secret";
  process.env.META_IG_USER_ID = "1789";
  process.env.META_IG_ACCESS_TOKEN = "ig-token";
  process.env.META_WEBHOOK_VERIFY_TOKEN = "verify-me";
  process.env.ADMIN_TOKEN = "admin";
  require("node:fs").rmSync("./data-test-social", { recursive: true, force: true });
});

import { offersFor } from "../src/sources/offers.js";
import { store } from "../src/store.js";
import { candidatePosts, extractHeuristic } from "../src/social/extract.js";
import { classify, setGraphFetch, usageFromHeaders } from "../src/social/graph.js";
import { follow, pollAccount, socialOffersNear } from "../src/social/ingest.js";
import type { SocialPost } from "../src/social/platforms.js";
import { categoryFromPage, social } from "../src/social/routes.js";
import { parseSignedRequest, seal, signState, unseal, verifyState, verifyWebhookSignature } from "../src/social/secrets.js";

// No-op for the file store; runs migrations when DATABASE_URL is set.
beforeAll(() => store.init());

const colombo = { lat: 6.9271, lng: 79.8612, countryCode: "LK" };
const today = new Date().toISOString();
const old = new Date(Date.now() - 60 * 86_400_000).toISOString();

const post = (id: string, text: string, extra: Partial<SocialPost> = {}): SocialPost => ({
  id, platform: "instagram", text, imageUrl: "https://cdn.example/p.jpg", permalink: `https://www.instagram.com/p/${id}/`, postedAt: today, ...extra,
});

type Call = { url: URL; method: string };
let calls: Call[] = [];
function mockGraph(handler: (url: URL) => { status?: number; body: unknown; headers?: Record<string, string> }) {
  calls = [];
  setGraphFetch(async (input, init) => {
    const url = new URL(String(input));
    calls.push({ url, method: init?.method ?? "GET" });
    const r = handler(url);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "content-type": "application/json", ...r.headers } });
  });
}

const igMedia = [
  { id: "1", caption: "Weekend special! 30% off all large pizzas. Use code PIZZA30 at checkout 🍕", media_type: "IMAGE", media_url: "https://cdn.example/1.jpg", permalink: "https://www.instagram.com/p/1/", timestamp: today },
  { id: "2", caption: "Meet our new chef, Kasun!", media_type: "IMAGE", media_url: "https://cdn.example/2.jpg", permalink: "https://www.instagram.com/p/2/", timestamp: today },
  { id: "3", caption: "Buy 1 get 1 on all milkshakes", media_type: "VIDEO", thumbnail_url: "https://cdn.example/3.jpg", permalink: "https://www.instagram.com/p/3/", timestamp: old },
];

beforeEach(async () => {
  for (const a of await store.allSocial()) await store.removeSocial(a.id);
});

describe("graph client", () => {
  it("classifies Meta errors", () => {
    expect(classify(400, 190, null)).toBe("auth");
    expect(classify(400, 4, null)).toBe("rate_limit");
    expect(classify(403, 10, null)).toBe("permission");
    expect(classify(400, 100, 33)).toBe("not_found");
    expect(classify(500, 1, null)).toBe("transient");
  });

  it("reads usage headers", () => {
    const h = new Headers({ "x-app-usage": '{"call_count":12,"total_time":40,"total_cputime":3}', "x-business-use-case-usage": '{"1":[{"type":"pages","call_count":91}]}' });
    expect(usageFromHeaders(h)).toBe(91);
  });

  it("signs every call with appsecret_proof", async () => {
    mockGraph(() => ({ body: { business_discovery: { id: "9", username: "napoli", media: { data: [] } } } }));
    const acc = await follow({ platform: "instagram", handle: "napoli", name: "Napoli", origin: "manual", lat: 6.93, lng: 79.86 });
    await pollAccount(acc);
    const u = calls[0].url;
    expect(u.pathname).toMatch(/^\/v\d+\.\d+\/1789$/);
    expect(u.searchParams.get("fields")).toContain("business_discovery.username(napoli)");
    expect(u.searchParams.get("appsecret_proof")).toBe(createHmac("sha256", "app-secret").update("ig-token").digest("hex"));
  });
});

describe("secrets", () => {
  it("round-trips sealed tokens and rejects tampering", () => {
    const s = seal("page-token");
    expect(s).not.toContain("page-token");
    expect(unseal(s)).toBe("page-token");
    expect(() => unseal(s.slice(0, -2) + "xx")).toThrow();
  });

  it("verifies OAuth state, webhook signatures and signed requests", () => {
    expect(verifyState(signState())).toBe(true);
    expect(verifyState("123.abc.def")).toBe(false);
    const body = '{"object":"page"}';
    const sig = "sha256=" + createHmac("sha256", "app-secret").update(body).digest("hex");
    expect(verifyWebhookSignature(body, sig)).toBe(true);
    expect(verifyWebhookSignature(body + " ", sig)).toBe(false);
    const payload = Buffer.from(JSON.stringify({ algorithm: "HMAC-SHA256", user_id: "42" })).toString("base64url");
    const signed = `${createHmac("sha256", "app-secret").update(payload).digest("base64url")}.${payload}`;
    expect(parseSignedRequest(signed)?.user_id).toBe("42");
    expect(parseSignedRequest(`x${signed}`)).toBeNull();
  });
});

describe("extraction", () => {
  it("keeps recent posts that may hold an offer", () => {
    const posts = [post("a", "20% off today"), post("b", "We're hiring! Join our friendly kitchen team this summer."), post("c", "", {}), post("d", "50% off", { postedAt: old }), post("e", "Sale!")];
    expect(candidatePosts(posts, new Set(["e"])).map((p) => p.id)).toEqual(["a", "c"]);
  });

  it("pulls obvious offers out of captions without AI", () => {
    const [o] = extractHeuristic([post("a", "Weekend special!\n30% off all large pizzas, code PIZZA30")]);
    expect(o.discount_text).toBe("30% OFF");
    expect(o.discount_percent).toBe(30);
    expect(o.promo_code).toBe("PIZZA30");
    expect(extractHeuristic([post("b", "Meet our new chef")])).toHaveLength(0);
  });
});

describe("polling", () => {
  it("turns an Instagram account's posts into local offers, once", async () => {
    mockGraph(() => ({ body: { business_discovery: { id: "9", username: "napoli", name: "Napoli Slice", media: { data: igMedia } } } }));
    const acc = await follow({ platform: "instagram", handle: "@Napoli", name: "Napoli Slice", category: "restaurants", origin: "manual", lat: 6.93, lng: 79.86 });
    expect(acc.id).toBe("instagram:napoli");

    const found = await pollAccount(acc);
    expect(found).toHaveLength(1);
    const o = found[0];
    expect(o.sourceType).toBe("instagram");
    expect(o.sourceAccount).toBe("@napoli");
    expect(o.sourceUrl).toBe("https://www.instagram.com/p/1/");
    expect(o.imageUrl).toBe("https://cdn.example/1.jpg");
    expect(o.currencyCode).toBeNull(); // no prices in the post
    expect(o.lat).toBe(6.93);

    const again = await pollAccount((await store.getSocial(acc.id))!);
    expect(again).toHaveLength(0); // every post already seen
    expect((await store.getSocial(acc.id))!.offers).toHaveLength(1);

    expect(await socialOffersNear(colombo, "restaurants", 5)).toHaveLength(1);
    expect(await socialOffersNear({ lat: 51.5, lng: -0.12 }, "restaurants", 5)).toHaveLength(0);

    const feed = await offersFor(colombo, "restaurants", 5);
    expect(feed.some((f) => f.sourceAccount === "@napoli")).toBe(true);
    expect((await store.findOffer(o.id))?.title).toBe(o.title);
  });

  it("marks accounts it can't read", async () => {
    mockGraph(() => ({ status: 400, body: { error: { message: "Invalid user id", code: 100 } } }));
    const a = await follow({ platform: "instagram", handle: "private_person", name: "x", origin: "discovered" });
    await pollAccount(a);
    expect((await store.getSocial(a.id))!.status).toBe("unavailable");

    // Facebook Page without its own token and without PPCA approval: wait for the business to connect.
    const fb = await follow({ platform: "facebook", handle: "cornergrocer", name: "Corner Grocer", origin: "discovered" });
    await pollAccount(fb);
    expect((await store.getSocial(fb.id))!.status).toBe("needs_connection");
  });

  it("reads a connected Page with its own token, and never downgrades it", async () => {
    mockGraph((u) => {
      expect(u.pathname).toMatch(/\/555\/posts$/);
      expect(u.searchParams.get("access_token")).toBe("page-token");
      return { body: { data: [{ id: "555_1", message: "Buy 2 get 1 free on all rice!", created_time: today, permalink_url: "https://facebook.com/555/posts/1", full_picture: "https://cdn.example/fb.jpg" }] } };
    });
    await follow({ platform: "facebook", handle: "555", name: "Harvest Basket", category: "groceries", origin: "connected", token: seal("page-token"), ownerUserId: "42", lat: 6.92, lng: 79.85 });
    const after = await follow({ platform: "facebook", handle: "555", name: "Harvest basket (from web)", origin: "discovered" });
    expect(after.origin).toBe("connected");
    expect(after.name).toBe("Harvest Basket");
    const found = await pollAccount(after);
    expect(found[0].discountText).toBe("BUY 2 GET 1");
    expect(found[0].sourceAccount).toBe("Harvest Basket");
  });
});

describe("routes", () => {
  it("verifies the webhook subscription", async () => {
    expect((await social.request("/v1/social/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=abc")).status).toBe(200);
    expect(await (await social.request("/v1/social/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=abc")).text()).toBe("abc");
    expect((await social.request("/v1/social/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=abc")).status).toBe(403);
  });

  it("rejects unsigned webhook deliveries", async () => {
    const body = JSON.stringify({ object: "page", entry: [] });
    expect((await social.request("/v1/social/webhook", { method: "POST", body })).status).toBe(401);
    const sig = "sha256=" + createHmac("sha256", "app-secret").update(body).digest("hex");
    expect((await social.request("/v1/social/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sig } })).status).toBe(200);
  });

  it("deletes a business's data on request", async () => {
    await follow({ platform: "facebook", handle: "777", name: "Shop", origin: "connected", token: seal("t"), ownerUserId: "42" });
    await follow({ platform: "facebook", handle: "888", name: "Other", origin: "connected", token: seal("t"), ownerUserId: "43" });
    const payload = Buffer.from(JSON.stringify({ algorithm: "HMAC-SHA256", user_id: "42" })).toString("base64url");
    const signed = `${createHmac("sha256", "app-secret").update(payload).digest("base64url")}.${payload}`;
    const res = await social.request("/v1/social/data-deletion", { method: "POST", body: new URLSearchParams({ signed_request: signed }) });
    expect(res.status).toBe(200);
    expect((await res.json()).confirmation_code).toHaveLength(16);
    expect((await store.getSocial("facebook:777"))).toBeUndefined();
    expect((await store.getSocial("facebook:888"))).toBeDefined();
  });

  it("guards admin endpoints and never leaks tokens", async () => {
    expect((await social.request("/v1/social/accounts")).status).toBe(401);
    await follow({ platform: "facebook", handle: "999", name: "Shop", origin: "connected", token: seal("secret-page-token") });
    const res = await social.request("/v1/social/accounts", { headers: { authorization: "Bearer admin" } });
    const text = await res.text();
    expect(text).toContain('"connected":true');
    expect(text).not.toContain("token\"");
  });

  it("redirects merchants to Facebook Login", async () => {
    const res = await social.request("/v1/social/connect");
    expect(res.status).toBe(302);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.hostname).toBe("www.facebook.com");
    expect(loc.searchParams.get("scope")).toBe("pages_show_list,pages_read_engagement,instagram_basic");
    expect(verifyState(loc.searchParams.get("state")!)).toBe(true);
  });

  it("maps Page categories", () => {
    expect(categoryFromPage("Pizza place")).toBe("restaurants");
    expect(categoryFromPage("Grocery Store")).toBe("groceries");
    expect(categoryFromPage("Coffee shop")).toBe("cafes");
    expect(categoryFromPage("Lawyer")).toBeNull();
  });
});
