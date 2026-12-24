import { Hono, type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { parseIntent } from "./ai/intent.js";
import { localCurrency } from "./lib/currency.js";
import { queueDeviceCheck } from "./jobs/queue.js";
import { allowedLength, LIMITS, takeSearch, unlimited } from "./billing/plan.js";
import { fail } from "./lib/http.js";
import { withEnglish } from "./lib/lang.js";
import { newId } from "./lib/id.js";
import { findOffers, searchByIntent } from "./sources/offers.js";
import { optionalAuth, type OptionalAuthEnv } from "./auth/middleware.js";
import { store } from "./store.js";
import { endedByCommunity, withCommunity } from "./community.js";
import { config } from "./config.js";
import { isWhatsApp } from "./whatsapp/alerts.js";
import { netHash, rateLimiter } from "./lib/net.js";
import { requireAdmin } from "./lib/admin.js";
import { CategorySchema, GeoSchema, IntentSchema, REPORT_REASONS, VOTES, WatchItemSchema, type Category } from "./types.js";

export const api = new Hono<OptionalAuthEnv>();

/** A ceiling on the AI behind the assistant, whatever the plan. */
const assistantLimit = rateLimiter("assistant", 120, 3_600_000);

/**
 * New area searches cost AI calls, and anyone can send coordinates, so each network
 * may start only so many an hour. Asking again for one it already started is free.
 */
const scanLimit = rateLimiter("scan", 60, 3_600_000);
const scansFor = (c: Context) => {
  const net = netHash(c);
  if (!net) return undefined;
  return async (key: string) => {
    const mark = `scan-asked:${net}:${key}`;
    if (await store.count(mark, 3_600_000, 0)) return true;
    if (!(await scanLimit(net))) return false;
    await store.count(mark, 3_600_000);
    return true;
  };
};

// WhatsApp chats are devices too, keyed by phone number: the public device API must never reach them.
api.use(
  "/v1/devices/:id/*",
  createMiddleware(async (c, next) => {
    if (isWhatsApp(c.req.param("id")!)) throw fail(404, "not found");
    await next();
  }),
);

api.get("/health", (c) => c.json({ ok: true, mode: config.aiEnabled ? "live" : "demo", provider: config.aiProvider }));

const AssistantBody = z.object({ text: z.string().min(1).max(500), location: GeoSchema, radiusKm: z.number().min(0.5).max(50).optional(), deviceId: z.string().min(6).max(100).optional() });

/** Natural-language / voice assistant: "find me grocery deals" -> offers. */
api.post("/v1/assistant", optionalAuth, async (c) => {
  const body = AssistantBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw fail(400, "text and location are required");
  const { text, location, radiusKm = 5, deviceId } = body.data;
  const user = c.get("user");
  const net = netHash(c);
  const who = user ? `user:${user.id}` : deviceId ? `device:${deviceId}` : `net:${net ?? "unknown"}`;
  if (!(await assistantLimit(net ?? who))) throw fail(429, "too many searches, try again later");
  if (!unlimited(user) && !(await takeSearch(who, user ? null : net))) throw fail(402, "You've used today's free searches.", "search_limit");
  const intent = await parseIntent(withEnglish(text), radiusKm, localCurrency(location));
  const found = await searchByIntent(location, intent, { mayScan: scansFor(c) });
  const reply =
    found.offers.length === 0 && !found.pending
      ? `${intent.reply} Nothing live yet — I'll keep watching and ping you.`
      : intent.reply;
  return c.json({ reply, intent, ...found });
});

/** The app checking back while the worker is still searching. No AI call, queues nothing. */
api.post("/v1/assistant/results", async (c) => {
  const body = z.object({ intent: IntentSchema, location: GeoSchema }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw fail(400, "intent and location are required");
  return c.json(await searchByIntent(body.data.location, body.data.intent, { queue: false }));
});

/** Personalised feed. Always pre-populated by the background hunter. */
api.get("/v1/feed", async (c) => {
  const q = c.req.query();
  const geo = GeoSchema.safeParse({
    lat: Number(q.lat), lng: Number(q.lng), city: q.city, region: q.region, country: q.country, countryCode: q.countryCode || undefined, currency: q.currency || undefined, timezone: q.timezone,
  });
  if (!geo.success) throw fail(400, "lat and lng are required");
  const radiusKm = Math.min(Math.max(Number(q.radiusKm) || 5, 0.5), 50);
  const requested = (q.categories ?? "").split(",").filter(Boolean);
  const cats = requested.map((x) => CategorySchema.safeParse(x)).filter((r) => r.success).map((r) => r.data as Category);
  const categories: Category[] = cats.length ? cats : ["restaurants", "groceries", "cafes", "fashion"];

  const mayScan = scansFor(c);
  const settled = await Promise.allSettled(categories.map((cat) => findOffers(geo.data, cat, radiusKm, { mayScan })));
  const found = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  const offers = found
    .flatMap((r) => r.offers)
    .filter((o) => o.distanceKm == null || o.distanceKm <= radiusKm * 1.25)
    .sort((a, b) => b.score - a.score);
  return c.json({ offers, pending: found.some((r) => r.pending), updatedAt: new Date().toISOString() });
});

api.get("/v1/offers/:id", async (c) => {
  const id = c.req.param("id");
  const offer = (await store.findOffer(id)) ?? (await store.getShare(id));
  // The offer page shows answers even when they say the deal ended, but never a hidden deal.
  const [withAnswers] = offer ? await withCommunity([offer], { keepEnded: true }) : [];
  if (!withAnswers) throw fail(404, "not found");
  return c.json(withAnswers);
});

/** 30 answers an hour per network (and per account), across all offers. */
const voteLimit = rateLimiter("vote", 30, 3_600_000);

/** "Still on?": a shopper says whether the deal worked for them. One answer per person, latest counts. */
api.post("/v1/offers/:id/feedback", optionalAuth, async (c) => {
  const body = z
    .object({ vote: z.enum(VOTES), deviceId: z.string().min(6).max(100).optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw fail(400, "vote must be valid or ended");
  const user = c.get("user");
  // Signed-in people count once across all their phones.
  const voter = user ? `user:${user.id}` : body.data.deviceId ? `device:${body.data.deviceId}` : null;
  if (!voter) throw fail(400, "deviceId is required when signed out");
  const net = netHash(c);
  if (!(await voteLimit(net ? `net:${net}` : voter)) || (user && !(await voteLimit(voter)))) throw fail(429, "too many answers, try again later");
  const id = c.req.param("id");
  if (!(await store.findOffer(id)) && !(await store.getShare(id))) throw fail(404, "not found");
  await store.vote(id, voter, body.data.vote, net);
  const community = (await store.community([id])).get(id) ?? null;
  return c.json({ community, ended: endedByCommunity(community) });
});

/** 10 reports an hour per network. */
const reportLimit = rateLimiter("report", 10, 3_600_000);

api.post("/v1/offers/:id/report", optionalAuth, async (c) => {
  const body = z
    .object({ reason: z.enum(REPORT_REASONS), note: z.string().trim().max(300).optional(), deviceId: z.string().min(6).max(100).optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw fail(400, "a reason is required");
  const user = c.get("user");
  const voter = user ? `user:${user.id}` : body.data.deviceId ? `device:${body.data.deviceId}` : null;
  if (!voter) throw fail(400, "deviceId is required when signed out");
  const net = netHash(c);
  if (!(await reportLimit(net ?? voter))) throw fail(429, "too many reports, try again later");
  const id = c.req.param("id");
  if (!(await store.findOffer(id)) && !(await store.getShare(id))) throw fail(404, "not found");
  await store.report(id, voter, body.data.reason, body.data.note || null, net);
  return c.json({ ok: true });
});

/* Moderation (Authorization: Bearer ADMIN_TOKEN). */
api.use("/v1/admin/*", requireAdmin);
api.get("/v1/admin/reports", async (c) => {
  const reports = await store.reports();
  return c.json(
    await Promise.all(
      reports.map(async (r) => {
        const o = (await store.findOffer(r.offerId)) ?? (await store.getShare(r.offerId));
        return { ...r, store: o?.storeName ?? null, title: o?.title ?? null, source: o?.sourceUrl ?? null };
      }),
    ),
  );
});
api.post("/v1/admin/offers/:id/:action{hide|restore}", async (c) => {
  await store.moderate(c.req.param("id"), c.req.param("action") === "hide");
  return c.json({ ok: true });
});

/** Register / update a device: push token, location, preferences. */
api.put("/v1/devices/:id", optionalAuth, async (c) => {
  const body = z
    .object({
      pushToken: z.string().max(200).nullable().optional(),
      location: GeoSchema.nullable().optional(),
      radiusKm: z.number().min(0.5).max(50).optional(),
      interests: z.array(CategorySchema).max(12).optional(),
      lang: z.enum(["en", "si", "ta"]).optional(),
    })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw fail(400, "invalid device payload");
  const patch = Object.fromEntries(Object.entries(body.data).filter(([, v]) => v !== undefined));
  // The phone's current account (or none, once it signs out) owns its alerts.
  const user = c.get("user");
  const device = await store.upsertDevice(c.req.param("id"), { ...patch, userId: user?.id ?? null });
  return c.json({ id: device.id, watchlist: device.watchlist });
});

api.get("/v1/devices/:id/watchlist", async (c) => c.json((await store.getDevice(c.req.param("id")))?.watchlist ?? []));

api.put("/v1/devices/:id/watchlist", optionalAuth, async (c) => {
  const body = z
    .array(WatchItemSchema.extend({ id: z.string().optional() }))
    .max(50)
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw fail(400, "invalid watchlist");
  const watchlist = body.data.map((w) => ({ ...w, id: w.id ?? newId() }));
  const current = (await store.getDevice(c.req.param("id")))?.watchlist.length ?? 0;
  if (watchlist.length > allowedLength(c.get("user"), current, LIMITS.watches)) throw fail(402, "Pinch Pro lets you watch more.", "watch_limit");
  const device = await store.upsertDevice(c.req.param("id"), { watchlist });
  // The worker checks right away so matches arrive quickly.
  await queueDeviceCheck(device.id);
  return c.json(watchlist);
});

api.get("/v1/devices/:id/alerts", async (c) => c.json((await store.getDevice(c.req.param("id")))?.alerts ?? []));

api.post("/v1/devices/:id/alerts/read", async (c) => {
  const d = await store.getDevice(c.req.param("id"));
  if (d) await store.upsertDevice(d.id, { alerts: d.alerts.map((a) => ({ ...a, read: true })) });
  return c.json({ ok: true });
});
