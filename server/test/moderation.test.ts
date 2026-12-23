import { exportPKCS8, generateKeyPair } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.DATA_DIR = "./data-test-moderation";
  process.env.ADMIN_TOKEN = "admin-secret";
  process.env.SUPPORT_EMAIL = "help@pinch.test";
  require("node:fs").rmSync("./data-test-moderation", { recursive: true, force: true });
});

import { appleRefreshToken, revokeApple } from "../src/auth/apple.js";
import { config } from "../src/config.js";
import { pages } from "../src/pages.js";
import { api } from "../src/routes.js";
import { share } from "../src/share/routes.js";
import { store } from "../src/store.js";
import type { Offer } from "../src/types.js";

beforeAll(() => store.init());
afterAll(() => vi.unstubAllGlobals());

const feed = async () => (await (await api.request("/v1/feed?lat=6.9271&lng=79.8612&countryCode=LK&categories=restaurants")).json()).offers as Offer[];
const report = (id: string, deviceId: string, reason = "scam") =>
  api.request(`/v1/offers/${id}/report`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason, deviceId }) });
const admin = (path: string, method = "GET", token = "admin-secret") => api.request(path, { method, headers: { authorization: `Bearer ${token}` } });

describe("reporting a deal", () => {
  it("hides it everywhere after three people, and a moderator can bring it back", async () => {
    const [o] = await feed();
    expect((await report(o.id, "device-1", "nonsense")).status).toBe(400);
    expect((await report("missing-offer", "device-1")).status).toBe(404);
    for (const d of ["device-1", "device-2", "device-3"]) expect((await report(o.id, d)).status).toBe(200);
    expect((await feed()).some((x) => x.id === o.id)).toBe(false);
    expect((await api.request(`/v1/offers/${o.id}`)).status).toBe(404);
    expect((await share.request(`/o/${o.id}`)).status).toBe(404);

    expect((await admin("/v1/admin/reports", "GET", "wrong")).status).toBe(401);
    const list = await (await admin("/v1/admin/reports")).json();
    expect(list[0]).toMatchObject({ offerId: o.id, hidden: true, store: o.storeName });
    await admin(`/v1/admin/offers/${o.id}/restore`, "POST");
    expect((await feed()).some((x) => x.id === o.id)).toBe(true);
  });
});

describe("store review pages", () => {
  it("serves privacy, terms and support with the contact address", async () => {
    for (const p of ["/privacy", "/terms", "/support"]) expect((await pages.request(p)).status).toBe(200);
    expect(await (await pages.request("/support")).text()).toContain("help@pinch.test");
  });
});

describe("Apple revocation", () => {
  it("does nothing without a key, and signs requests when there is one", async () => {
    expect(await appleRefreshToken("code")).toBeNull();
    const { privateKey } = await generateKeyPair("ES256", { extractable: true });
    Object.assign(config.auth, { appleTeamId: "TEAM", appleKeyId: "KEY", applePrivateKey: await exportPKCS8(privateKey) });
    const calls: { url: string; body: URLSearchParams }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), body: init.body as URLSearchParams });
      return Response.json({ refresh_token: "r-1" });
    });
    expect(await appleRefreshToken("code-1")).toBe("r-1");
    await revokeApple("r-1");
    expect(calls.map((c) => c.url)).toEqual(["https://appleid.apple.com/auth/token", "https://appleid.apple.com/auth/revoke"]);
    expect(calls[1].body.get("token")).toBe("r-1");
    expect(calls[1].body.get("client_secret")!.split(".")).toHaveLength(3);
  });
});
