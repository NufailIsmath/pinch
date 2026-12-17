import { beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.DATA_DIR = "./data-test-feedback";
  process.env.PUBLIC_URL = "https://api.pinch.test";
  require("node:fs").rmSync("./data-test-feedback", { recursive: true, force: true });
});

import { confirmedRecently, endedByCommunity } from "../src/community.js";
import { api } from "../src/routes.js";
import { endsLabel, renderCard } from "../src/share/card.js";
import { share } from "../src/share/routes.js";
import { store } from "../src/store.js";
import type { Offer } from "../src/types.js";

beforeAll(() => store.init());

const loc = "lat=6.9271&lng=79.8612&countryCode=LK";
const feed = async (cat = "groceries") => (await (await api.request(`/v1/feed?${loc}&categories=${cat}`)).json()).offers as Offer[];
const vote = (id: string, v: string, deviceId?: string, ip?: string) =>
  api.request(`/v1/offers/${id}/feedback`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(ip ? { "x-forwarded-for": `203.0.113.250, ${ip}` } : {}) },
    body: JSON.stringify({ vote: v, deviceId }),
  });

describe("still on?", () => {
  it("decides from the latest answers", () => {
    const at = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    expect(endedByCommunity({ valid: 0, ended: 1, lastValidAt: null, lastEndedAt: at(1) })).toBe(false); // one report isn't enough
    expect(endedByCommunity({ valid: 0, ended: 2, lastValidAt: null, lastEndedAt: at(1) })).toBe(true);
    expect(endedByCommunity({ valid: 1, ended: 2, lastValidAt: at(0.5), lastEndedAt: at(1) })).toBe(false); // confirmed since
    expect(confirmedRecently({ valid: 1, ended: 0, lastValidAt: at(3), lastEndedAt: null })).toBe(true);
    expect(confirmedRecently({ valid: 1, ended: 0, lastValidAt: at(72), lastEndedAt: null })).toBe(false);
    expect(confirmedRecently({ valid: 1, ended: 1, lastValidAt: at(3), lastEndedAt: at(2) })).toBe(false);
  });

  it("lifts confirmed deals and hides ones reported ended", async () => {
    const [first, second] = await feed();
    expect((await vote(first.id, "valid", "device-aaa")).status).toBe(200);

    const after = await feed();
    const confirmed = after.find((o) => o.id === first.id)!;
    expect(confirmed.community).toMatchObject({ valid: 1, ended: 0 });
    expect(confirmed.score).toBeGreaterThan(first.score);

    const r1 = await (await vote(second.id, "ended", "device-aaa")).json();
    expect(r1).toMatchObject({ ended: false, community: { ended: 1 } });
    expect((await feed()).some((o) => o.id === second.id)).toBe(true);
    // Same person again doesn't count twice.
    await vote(second.id, "ended", "device-aaa");
    expect((await feed()).some((o) => o.id === second.id)).toBe(true);
    const r2 = await (await vote(second.id, "ended", "device-bbb")).json();
    expect(r2.ended).toBe(true);
    expect((await feed()).some((o) => o.id === second.id)).toBe(false);

    // The offer page still opens, with the answers, so the app can say why.
    const page = await (await api.request(`/v1/offers/${second.id}`)).json();
    expect(page.community).toMatchObject({ ended: 2 });
  });

  it("doesn't let one network fake a crowd", async () => {
    process.env.TRUST_PROXY = "true";
    try {
      const [, , o] = await feed();
      let r: { ended: boolean; community: { ended: number } } | undefined;
      for (const d of ["fake-0001", "fake-0002", "fake-0003", "fake-0004"]) r = await (await vote(o.id, "ended", d, "198.51.100.7")).json();
      expect(r).toMatchObject({ ended: false, community: { ended: 1 } });
      expect((await feed()).some((x) => x.id === o.id)).toBe(true);
      // A different network is a second person; addresses in one IPv6 /64 are one network.
      await vote(o.id, "ended", "fake-0005", "2001:db8:1:2::a");
      r = await (await vote(o.id, "ended", "fake-0006", "2001:db8:1:2:ffff::1")).json();
      expect(r).toMatchObject({ ended: true, community: { ended: 2 } });
      expect((await feed()).some((x) => x.id === o.id)).toBe(false);

      // 30 answers an hour per network.
      const [p] = await feed("cafes");
      const codes: number[] = [];
      for (let i = 0; i < 31; i++) codes.push((await vote(p.id, "valid", `burst-${i}00`, "192.0.2.99")).status);
      expect(codes.slice(0, 30).every((c) => c === 200)).toBe(true);
      expect(codes[30]).toBe(429);
      expect((await vote(p.id, "valid", "burst-other", "192.0.2.100")).status).toBe(200);
    } finally {
      delete process.env.TRUST_PROXY;
    }
  });

  it("validates answers", async () => {
    const [o] = await feed("cafes");
    expect((await vote(o.id, "maybe", "device-aaa")).status).toBe(400);
    expect((await vote(o.id, "valid")).status).toBe(400); // signed out needs a device id
    expect((await vote("doesnotexist", "valid", "device-aaa")).status).toBe(404);
  });
});

describe("sharing", () => {
  it("makes a link with a WhatsApp preview", async () => {
    const [o] = await feed("restaurants");
    const res = await share.request(`/v1/offers/${o.id}/share`, { method: "POST" });
    const { url, text } = await res.json();
    expect(url).toBe(`https://api.pinch.test/o/${o.id}`);
    expect(text).toContain(o.storeName);
    expect(text.endsWith(url)).toBe(true);

    const html = await (await share.request(`/o/${o.id}`)).text();
    expect(html).toContain(`<meta property="og:image" content="https://api.pinch.test/o/${o.id}/card.png">`);
    expect(html).toContain('og:title');
    expect(html).toContain(`pinch://offer/${o.id}`);

    const png = await share.request(`/o/${o.id}/card.png`);
    expect(png.headers.get("content-type")).toBe("image/png");
    const bytes = new Uint8Array(await png.arrayBuffer());
    expect([...bytes.slice(1, 4)].map((b) => String.fromCharCode(b)).join("")).toBe("PNG");
    expect(bytes.length).toBeLessThan(300_000); // WhatsApp skips large preview images
  });

  it("keeps working after the offer leaves the cache", async () => {
    const [o] = await feed("fashion");
    await share.request(`/v1/offers/${o.id}/share`, { method: "POST" });
    await store.setScan("any", "fashion", []);
    vi.spyOn(store, "findOffer").mockResolvedValue(undefined);
    expect((await share.request(`/o/${o.id}`)).status).toBe(200);
    expect((await api.request(`/v1/offers/${o.id}`)).status).toBe(200);
    vi.restoreAllMocks();
    expect((await share.request(`/o/nothere123`)).status).toBe(404);
    expect((await share.request(`/v1/offers/nothere123/share`, { method: "POST" })).status).toBe(404);
  });

  it("escapes what it shows", async () => {
    const evil: Offer = { ...(await feed("beauty"))[0], id: "evil000001", title: `<script>alert(1)</script>`, storeName: `"><img src=x>` };
    await store.putShare(evil);
    const html = await (await share.request(`/o/evil000001`)).text();
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain(`"><img src=x>`);
  });

  it("labels the end date", () => {
    const d = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    expect(endsLabel({ validUntil: d(0) })).toBe("Ends today");
    expect(endsLabel({ validUntil: d(1) })).toBe("Ends tomorrow");
    expect(endsLabel({ validUntil: d(5) })).toBe("Ends in 5 days");
    expect(endsLabel({ validUntil: null })).toBeNull();
  });

  it("renders cards for long and short deals", async () => {
    const base = (await feed("groceries"))[0];
    for (const o of [base, { ...base, discountText: "FREE DELIVERY OVER RS 9,000", title: "A very long title ".repeat(8), promoCode: "SAVEBIG2026" }]) {
      const png = await renderCard(o);
      expect(png.length).toBeGreaterThan(5_000);
    }
  });

  it("renders Sinhala and Tamil with their own fonts", async () => {
    const base = (await feed("groceries"))[0];
    const si = await renderCard({ ...base, id: "si", storeName: "කීල්ස් සුපර්", discountText: "20% වට්ටම්", title: "සියලුම එළවළු සඳහා සතියේ අවසානයේ විශේෂ මිල" });
    const ta = await renderCard({ ...base, id: "ta", storeName: "சரவணா ஸ்டோர்ஸ்", discountText: "30% தள்ளுபடி", title: "அனைத்து காய்கறிகளுக்கும் வார இறுதி சிறப்பு விலை" });
    const { GlobalFonts } = await import("@napi-rs/canvas");
    const families = GlobalFonts.families.map((f) => f.family);
    expect(families).toEqual(expect.arrayContaining(["Inter", "Noto Sans Sinhala", "Noto Sans Tamil"]));
    expect(si.length).toBeGreaterThan(5_000);
    expect(ta.length).toBeGreaterThan(5_000);
    expect(si.equals(ta)).toBe(false);
  });
});
