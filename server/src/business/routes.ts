import { createHash, timingSafeEqual } from "node:crypto";
import { fail } from "../lib/http.js";
import { Hono } from "hono";
import { z } from "zod";
import { optionalAuth, type OptionalAuthEnv } from "../auth/middleware.js";
import { config } from "../config.js";
import { isAdmin } from "../lib/admin.js";
import { page } from "../lib/html.js";
import { netHash, rateLimiter } from "../lib/net.js";
import { store } from "../store.js";
import { EVENTS, type StoreStats } from "../types.js";
import { dashboardBody, dashboardHead } from "./page.js";
import { storeAccessKey, storeKey, today } from "./stats.js";

export const business = new Hono<OptionalAuthEnv>();

/** 300 events an hour per network: generous for shoppers, a ceiling for inflation. */
const limit = rateLimiter("event", 300, 3_600_000);

/** The app says a deal was viewed, saved, or its directions opened. */
business.post("/v1/offers/:id/event", optionalAuth, async (c) => {
  const body = z
    .object({ kind: z.enum(EVENTS), deviceId: z.string().min(6).max(100) })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw fail(400, "kind and deviceId are required");
  const user = c.get("user");
  const who = user ? `user:${user.id}` : `device:${body.data.deviceId}`;
  if (!(await limit(netHash(c) ?? who))) throw fail(429, "too many events");
  const id = c.req.param("id");
  const offer = (await store.findOffer(id)) ?? (await store.getShare(id));
  if (!offer) throw fail(404, "not found");
  const day = today();
  // Hashed with the day, so it can't be used to follow someone from one day to the next.
  const actor = createHash("sha256").update(`${day}:${who}`).digest("base64url").slice(0, 22);
  await store.addEvent({ offerId: id, kind: body.data.kind, actor, day, store: storeKey(offer.storeName), title: offer.title });
  return c.json({ ok: true });
});

const DAYS = 30;

/** Totals for one shop over the last 30 days. Counts only: nothing about who. */
business.get("/v1/business/stats", async (c) => {
  const name = c.req.query("store") ?? "";
  const given = Buffer.from((c.req.header("authorization") ?? "").replace(/^Bearer /, ""));
  const want = Buffer.from(storeAccessKey(name) ?? "");
  if (!name || !want.length || given.length !== want.length || !timingSafeEqual(given, want)) throw fail(401, "unauthorized");

  const days = Array.from({ length: DAYS }, (_, i) => today(Date.now() - (DAYS - 1 - i) * 86_400_000));
  const rows = await store.storeEvents(storeKey(name), days[0]!);
  const zero = () => ({ view: 0, save: 0, directions: 0 });
  const stats: StoreStats = { totals: zero(), days: days.map((day) => ({ day, ...zero() })), deals: [] };
  const byDay = new Map(stats.days.map((d) => [d.day, d]));
  const deals = new Map<string, StoreStats["deals"][number]>();
  for (const r of rows) {
    stats.totals[r.kind] += r.n;
    const d = byDay.get(r.day);
    if (d) d[r.kind] += r.n;
    const deal = deals.get(r.offerId) ?? { offerId: r.offerId, title: r.title, ...zero() };
    deal[r.kind] += r.n;
    deals.set(r.offerId, deal);
  }
  stats.deals = [...deals.values()].sort((a, b) => b.view - a.view);
  c.header("cache-control", "private, no-store");
  return c.json(stats);
});

/** Make a shop's private link (Authorization: Bearer ADMIN_TOKEN). Send it only to that shop. */
business.post("/v1/admin/business-link", async (c) => {
  if (!isAdmin(c.req.header("authorization"))) throw fail(401, "unauthorized");
  const body = z.object({ store: z.string().trim().min(2).max(120) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw fail(400, "store is required");
  const q = new URLSearchParams({ store: body.data.store, key: storeAccessKey(body.data.store)! });
  return c.json({ url: `${config.publicUrl}/business/dashboard#${q}` });
});

business.get("/business/dashboard", (c) => {
  c.header("referrer-policy", "no-referrer");
  return c.html(page("Your deals", dashboardBody, dashboardHead));
});
