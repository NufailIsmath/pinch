import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MemoryRepo } from "../src/db/memory.js";
import { PgRepo } from "../src/db/pg.js";
import type { Repo } from "../src/db/repo.js";
import type { Offer, SocialAccount } from "../src/types.js";

/**
 * The same checks against both stores. Postgres runs when TEST_DATABASE_URL points
 * at a database with PostGIS available (its public schema is wiped first).
 */
const pgUrl = process.env.TEST_DATABASE_URL;

const offer = (id: string, extra: Partial<Offer> = {}): Offer => ({
  id, title: `Deal ${id}`, description: null, storeName: "Shop", storeAddress: null, category: "restaurants",
  discountText: "20% OFF", discountPercent: 20, price: null, originalPrice: null, currency: null, promoCode: null,
  conditions: null, validUntil: null, sourceUrl: "https://example.com", sourceType: "website", imageUrl: null,
  sourceAccount: null, hours: null, lat: 6.9271, lng: 79.8612, distanceKm: null, tags: [], foundAt: new Date().toISOString(), score: 1,
  ...extra,
});

const account = (id: string, offers: Offer[]): SocialAccount => ({
  id, platform: "instagram", handle: id.split(":")[1], name: "Shop", category: "restaurants", lat: 6.93, lng: 79.86,
  address: null, hours: null, origin: "manual", token: null, igUserId: null, ownerUserId: null, status: "active",
  lastError: null, lastPolledAt: null, seenPostIds: ["p1"], offers, addedAt: new Date().toISOString(),
});

const colombo = { lat: 6.9271, lng: 79.8612 };
const kandy = { lat: 7.2906, lng: 80.6337 }; // ~95 km away

const backends: [string, () => Promise<Repo>][] = [["memory", async () => new MemoryRepo(null)]];
if (pgUrl) {
  backends.push([
    "postgres",
    async () => {
      const repo = new PgRepo(pgUrl, { max: 2 });
      await repo.sql.unsafe("drop schema if exists public cascade; create schema public;");
      await repo.init();
      await repo.init(); // migrations apply once
      return repo;
    },
  ]);
}

describe.each(backends)("%s store", (_name, make) => {
  let repo: Repo;
  beforeAll(async () => {
    repo = await make();
  });
  afterAll(async () => repo.close());

  it("keeps devices", async () => {
    expect(await repo.getDevice("d1")).toBeUndefined();
    const d = await repo.upsertDevice("d1", { radiusKm: 3, interests: ["groceries"], location: { ...colombo, currency: "LKR" } });
    expect(d).toMatchObject({ id: "d1", radiusKm: 3, interests: ["groceries"], watchlist: [], userId: null });
    await repo.upsertDevice("d1", { notifiedOfferIds: ["a", "b"], alerts: [{ id: "x", watchItemId: "w", offerId: "a", title: "t", body: "b", createdAt: "2026-01-01", read: false }] });
    const again = await repo.getDevice("d1");
    expect(again?.radiusKm).toBe(3);
    expect(again?.location?.currency).toBe("LKR");
    expect(again?.notifiedOfferIds).toEqual(["a", "b"]);
    expect(again?.alerts).toHaveLength(1);
    expect((await repo.allDevices()).map((x) => x.id)).toContain("d1");
  });

  it("caches web scans per cell and category, in order", async () => {
    expect(await repo.getScan("6.95,79.85", "restaurants")).toBeUndefined();
    await repo.setScan("6.95,79.85", "restaurants", [offer("w1"), offer("w2", { lat: null, lng: null })]);
    const scan = await repo.getScan("6.95,79.85", "restaurants");
    expect(scan?.offers.map((o) => o.id)).toEqual(["w1", "w2"]);
    expect(Date.now() - scan!.fetchedAt).toBeLessThan(60_000);
    await repo.setScan("6.95,79.85", "restaurants", [offer("w3")]);
    expect((await repo.getScan("6.95,79.85", "restaurants"))?.offers.map((o) => o.id)).toEqual(["w3"]);
    await repo.setScan("6.95,79.85", "groceries", []);
    expect((await repo.getScan("6.95,79.85", "groceries"))?.offers).toEqual([]);
    expect((await repo.findOffer("w3"))?.title).toBe("Deal w3");
    expect(await repo.findOffer("w1")).toBeUndefined();
  });

  it("stores social accounts with their offers and finds them nearby", async () => {
    const acc = account("instagram:napoli", [offer("s1", { sourceType: "instagram" }), offer("s2", { category: "cafes" }), offer("s3", { validUntil: "2020-01-01" })]);
    await repo.putSocial(acc);
    const got = await repo.getSocial(acc.id);
    expect(got?.offers.map((o) => o.id)).toEqual(["s1", "s2", "s3"]);
    expect(got?.seenPostIds).toEqual(["p1"]);

    const near = await repo.socialOffersNear(colombo, "restaurants", 5);
    expect(near.map((o) => o.id)).toEqual(["s1"]); // s3 expired, s2 another category
    expect(await repo.socialOffersNear(kandy, "restaurants", 5)).toEqual([]);
    expect((await repo.socialOffersNear(kandy, "restaurants", 120)).map((o) => o.id)).toEqual(["s1"]);

    await repo.patchSocial(acc.id, { status: "unavailable", lastPolledAt: 123 });
    const patched = await repo.getSocial(acc.id);
    expect(patched?.status).toBe("unavailable");
    expect(patched?.lastPolledAt).toBe(123);
    expect(patched?.offers).toHaveLength(3); // patch without offers keeps them

    await repo.patchSocial(acc.id, { offers: [offer("s4")] });
    expect((await repo.getSocial(acc.id))?.offers.map((o) => o.id)).toEqual(["s4"]);
    expect(await repo.patchSocial("instagram:nobody", { status: "active" })).toBeUndefined();

    // The store's own post wins over the same id from a web scan.
    await repo.setScan("6.90,79.85", "restaurants", [offer("s4", { title: "From the web" })]);
    expect((await repo.findOffer("s4"))?.title).toBe("Deal s4");

    expect((await repo.allSocial()).map((a) => a.id)).toEqual([acc.id]);
    await repo.removeSocial(acc.id);
    expect(await repo.getSocial(acc.id)).toBeUndefined();
    expect(await repo.socialOffersNear(colombo, "restaurants", 5)).toEqual([]);
  });

  it("counts one answer per voter, latest wins", async () => {
    expect((await repo.community(["v1"])).size).toBe(0);
    await repo.vote("v1", "device:a", "valid");
    await repo.vote("v1", "device:b", "ended");
    await repo.vote("v1", "device:b", "valid"); // changed their mind
    await repo.vote("v1", "user:c", "ended");
    await repo.vote("v2", "device:a", "ended");
    const m = await repo.community(["v1", "v2", "v3", "v1"]);
    expect(m.get("v1")).toMatchObject({ valid: 2, ended: 1 });
    expect(m.get("v1")!.lastValidAt).toBeTruthy();
    expect(m.get("v2")).toMatchObject({ valid: 0, ended: 1, lastValidAt: null });
    expect(m.has("v3")).toBe(false);
  });

  it("counts signed-out answers once per network", async () => {
    await repo.vote("n1", "device:x1", "ended", "netA");
    await repo.vote("n1", "device:x2", "ended", "netA"); // new device id, same Wi-Fi
    await repo.vote("n1", "device:x3", "ended", "netA");
    expect((await repo.community(["n1"])).get("n1")).toMatchObject({ valid: 0, ended: 1 });
    await repo.vote("n1", "device:x2", "valid", "netA"); // latest on the network wins
    expect((await repo.community(["n1"])).get("n1")).toMatchObject({ valid: 1, ended: 0 });
    // Another network, and signed-in people (even on the same network), count on their own.
    await repo.vote("n1", "device:y1", "ended", "netB");
    await repo.vote("n1", "user:u1", "ended", "netA");
    await repo.vote("n1", "user:u2", "ended", "netA");
    expect((await repo.community(["n1"])).get("n1")).toMatchObject({ valid: 1, ended: 3 });
    // One device moving between networks is still one answer.
    await repo.vote("n2", "device:z", "ended", "netA");
    await repo.vote("n2", "device:z", "ended", "netB");
    await repo.vote("n2", "device:z", "ended", "netC");
    expect((await repo.community(["n2"])).get("n2")).toMatchObject({ ended: 1 });
  });

  it("keeps a WhatsApp chat until it's deleted", async () => {
    const at = new Date().toISOString();
    await repo.upsertDevice("wa:94770000000", { whatsapp: { lastInboundAt: at, pendingText: "pizza" } });
    await repo.upsertDevice("wa:94770000000", { radiusKm: 3 });
    expect((await repo.getDevice("wa:94770000000"))?.whatsapp).toEqual({ lastInboundAt: at, pendingText: "pizza" });
    await repo.deleteDevice("wa:94770000000");
    expect(await repo.getDevice("wa:94770000000")).toBeUndefined();
  });

  it("hides a deal reported by enough different people, unless a moderator says otherwise", async () => {
    await repo.report("r1", "device:a", "scam", "not real", "netA");
    await repo.report("r1", "device:b", "wrong", null, "netA"); // same network: one person
    await repo.report("r1", "device:c", "wrong", null, "netB");
    expect((await repo.hiddenOffers(["r1", "r2"])).size).toBe(0);
    await repo.report("r1", "user:u", "wrong", null, "netB");
    expect([...(await repo.hiddenOffers(["r1", "r2"]))]).toEqual(["r1"]);
    expect((await repo.reports()).find((r) => r.offerId === "r1")).toMatchObject({ reporters: 3, reasons: ["scam", "wrong"], notes: ["not real"], hidden: true });
    await repo.moderate("r1", false);
    expect((await repo.hiddenOffers(["r1"])).size).toBe(0);
    await repo.moderate("r2", true);
    expect([...(await repo.hiddenOffers(["r2"]))]).toEqual(["r2"]);
  });

  it("keeps shared offers", async () => {
    expect(await repo.getShare("sh1")).toBeUndefined();
    await repo.putShare(offer("sh1"));
    await repo.putShare(offer("sh1", { title: "Updated" }));
    expect((await repo.getShare("sh1"))?.title).toBe("Updated");
  });

  it("keeps users, their synced data and sessions", async () => {
    const u = await repo.createUser({ provider: "apple", sub: "apple-1", email: "a@privaterelay.appleid.com", name: null });
    expect(u).toMatchObject({ appleSub: "apple-1", googleSub: null, watchlist: [], saved: [], used: [], prefs: null, changedAt: {} });
    expect((await repo.findUser("apple", "apple-1"))?.id).toBe(u.id);
    expect(await repo.findUser("google", "apple-1")).toBeUndefined();

    // Fills blanks, never overwrites.
    await repo.updateProfile(u.id, { name: "Nimal", email: "other@example.com", googleSub: "g-1" });
    const p = await repo.getUser(u.id);
    expect(p).toMatchObject({ name: "Nimal", email: "a@privaterelay.appleid.com", googleSub: "g-1" });
    expect((await repo.findUser("google", "g-1"))?.id).toBe(u.id);

    const at = "2026-12-01T10:00:00.000Z";
    await repo.setUserData(u.id, { watchlist: [{ id: "w", kind: "store", label: "Keells" }], changedAt: { watchlist: at } });
    await repo.setUserData(u.id, { prefs: { radiusKm: 2, interests: ["cafes"], expiryReminders: false }, changedAt: { prefs: at } });
    const d = await repo.getUser(u.id);
    expect(d?.watchlist).toHaveLength(1); // untouched by the second write
    expect(d?.prefs?.radiusKm).toBe(2);
    expect(d?.changedAt).toEqual({ watchlist: at, prefs: at });

    const e = { offerId: "o1", kind: "view" as const, actor: "a1", day: "2026-12-20", store: "keells", title: "Rice" };
    await repo.addEvent(e);
    await repo.addEvent(e); // the same phone again that day
    await repo.addEvent({ ...e, actor: "a2" });
    await repo.addEvent({ ...e, day: "2026-11-01" });
    expect(await repo.storeEvents("keells", "2026-12-01")).toEqual([{ offerId: "o1", title: "Rice", kind: "view", day: "2026-12-20", n: 2 }]);

    await repo.createSession("hash-1", u.id, new Date(Date.now() + 60_000));
    await repo.createSession("hash-old", u.id, new Date(Date.now() - 1000));
    expect((await repo.sessionUser("hash-1"))?.id).toBe(u.id);
    expect(await repo.sessionUser("hash-old")).toBeUndefined();
    expect(await repo.sessionUser("nope")).toBeUndefined();

    await repo.upsertDevice("d-user", { userId: u.id });
    expect((await repo.devicesForUser(u.id)).map((x) => x.id)).toEqual(["d-user"]);

    await repo.deleteSession("hash-1");
    expect(await repo.sessionUser("hash-1")).toBeUndefined();

    await repo.createSession("hash-2", u.id, new Date(Date.now() + 60_000));
    await repo.deleteUser(u.id);
    expect(await repo.getUser(u.id)).toBeUndefined();
    expect(await repo.sessionUser("hash-2")).toBeUndefined();
    expect((await repo.getDevice("d-user"))?.userId).toBeNull(); // the phone stays, unlinked
  });
});
