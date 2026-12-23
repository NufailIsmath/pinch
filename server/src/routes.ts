import { Hono } from "hono";
import { z } from "zod";
import { parseIntent } from "./ai/intent.js";
import { localCurrency } from "./lib/currency.js";
import { checkDevice } from "./jobs/hunter.js";
import { withEnglish } from "./lib/lang.js";
import { newId } from "./lib/id.js";
import { offersFor, searchByIntent } from "./sources/offers.js";
import { currentUser } from "./auth/routes.js";
import { store } from "./store.js";
import { endedByCommunity, withCommunity } from "./community.js";
import { config } from "./config.js";
import { isWhatsApp } from "./whatsapp/alerts.js";
import { netHash, rateLimiter } from "./lib/net.js";
import { isAdmin } from "./lib/admin.js";
import { CategorySchema, GeoSchema, REPORT_REASONS, VOTES, WatchItemSchema, type Category } from "./types.js";

export const api = new Hono();

const bad = (msg: string) => ({ error: msg });

// WhatsApp chats are devices too, keyed by phone number: the public device API must never reach them.
api.use("/v1/devices/:id/*", async (c, next) => (isWhatsApp(c.req.param("id")) ? c.json(bad("not found"), 404) : next()));

api.get("/health", (c) => c.json({ ok: true, mode: config.aiEnabled ? "live" : "demo", provider: config.aiProvider }));

/** Natural-language / voice assistant: "find me grocery deals" -> offers. */
api.post("/v1/assistant", async (c) => {
  const body = z
    .object({ text: z.string().min(1).max(500), location: GeoSchema, radiusKm: z.number().min(0.5).max(50).optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json(bad("text and location are required"), 400);
  const { text, location, radiusKm = 5 } = body.data;
  const intent = await parseIntent(withEnglish(text), radiusKm, localCurrency(location));
  const offers = await searchByIntent(location, intent);
  const reply =
    offers.length === 0
      ? `${intent.reply} Nothing live yet — I'll keep watching and ping you.`
      : intent.reply;
  return c.json({ reply, intent, offers });
});

/** Personalised feed. Always pre-populated by the background hunter. */
api.get("/v1/feed", async (c) => {
  const q = c.req.query();
  const geo = GeoSchema.safeParse({
    lat: Number(q.lat), lng: Number(q.lng), city: q.city, region: q.region, country: q.country, countryCode: q.countryCode || undefined, currency: q.currency || undefined, timezone: q.timezone,
  });
  if (!geo.success) return c.json(bad("lat and lng are required"), 400);
  const radiusKm = Math.min(Math.max(Number(q.radiusKm) || 5, 0.5), 50);
  const requested = (q.categories ?? "").split(",").filter(Boolean);
  const cats = requested.map((x) => CategorySchema.safeParse(x)).filter((r) => r.success).map((r) => r.data as Category);
  const categories: Category[] = cats.length ? cats : ["restaurants", "groceries", "cafes", "fashion"];

  const settled = await Promise.allSettled(categories.map((cat) => offersFor(geo.data, cat, radiusKm)));
  const offers = settled
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .filter((o) => o.distanceKm == null || o.distanceKm <= radiusKm * 1.25)
    .sort((a, b) => b.score - a.score);
  return c.json({ offers, updatedAt: new Date().toISOString() });
});

api.get("/v1/offers/:id", async (c) => {
  const id = c.req.param("id");
  const offer = (await store.findOffer(id)) ?? (await store.getShare(id));
  // The offer page shows answers even when they say the deal ended, but never a hidden deal.
  const [withAnswers] = offer ? await withCommunity([offer], { keepEnded: true }) : [];
  if (!withAnswers) return c.json(bad("not found"), 404);
  return c.json(withAnswers);
});

/** 30 answers an hour per network (and per account), across all offers. */
const voteLimit = rateLimiter(30, 3_600_000);

/** "Still on?": a shopper says whether the deal worked for them. One answer per person, latest counts. */
api.post("/v1/offers/:id/feedback", async (c) => {
  const body = z
    .object({ vote: z.enum(VOTES), deviceId: z.string().min(6).max(100).optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json(bad("vote must be valid or ended"), 400);
  const user = await currentUser(c);
  // Signed-in people count once across all their phones.
  const voter = user ? `user:${user.id}` : body.data.deviceId ? `device:${body.data.deviceId}` : null;
  if (!voter) return c.json(bad("deviceId is required when signed out"), 400);
  const net = netHash(c);
  if (!voteLimit(net ? `net:${net}` : voter) || (user && !voteLimit(voter))) return c.json(bad("too many answers, try again later"), 429);
  const id = c.req.param("id");
  if (!(await store.findOffer(id)) && !(await store.getShare(id))) return c.json(bad("not found"), 404);
  await store.vote(id, voter, body.data.vote, net);
  const community = (await store.community([id])).get(id) ?? null;
  return c.json({ community, ended: endedByCommunity(community) });
});

/** 10 reports an hour per network. */
const reportLimit = rateLimiter(10, 3_600_000);

api.post("/v1/offers/:id/report", async (c) => {
  const body = z
    .object({ reason: z.enum(REPORT_REASONS), note: z.string().trim().max(300).optional(), deviceId: z.string().min(6).max(100).optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json(bad("a reason is required"), 400);
  const user = await currentUser(c);
  const voter = user ? `user:${user.id}` : body.data.deviceId ? `device:${body.data.deviceId}` : null;
  if (!voter) return c.json(bad("deviceId is required when signed out"), 400);
  const net = netHash(c);
  if (!reportLimit(net ?? voter)) return c.json(bad("too many reports, try again later"), 429);
  const id = c.req.param("id");
  if (!(await store.findOffer(id)) && !(await store.getShare(id))) return c.json(bad("not found"), 404);
  await store.report(id, voter, body.data.reason, body.data.note || null, net);
  return c.json({ ok: true });
});

/* Moderation (Authorization: Bearer ADMIN_TOKEN). */
api.use("/v1/admin/*", async (c, next) => (isAdmin(c.req.header("authorization")) ? next() : c.json(bad("unauthorized"), 401)));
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
api.put("/v1/devices/:id", async (c) => {
  const body = z
    .object({
      pushToken: z.string().max(200).nullable().optional(),
      location: GeoSchema.nullable().optional(),
      radiusKm: z.number().min(0.5).max(50).optional(),
      interests: z.array(CategorySchema).max(12).optional(),
    })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json(bad("invalid device payload"), 400);
  const patch = Object.fromEntries(Object.entries(body.data).filter(([, v]) => v !== undefined));
  // The phone's current account (or none, once it signs out) owns its alerts.
  const user = await currentUser(c);
  const device = await store.upsertDevice(c.req.param("id"), { ...patch, userId: user?.id ?? null });
  return c.json({ id: device.id, watchlist: device.watchlist });
});

api.get("/v1/devices/:id/watchlist", async (c) => c.json((await store.getDevice(c.req.param("id")))?.watchlist ?? []));

api.put("/v1/devices/:id/watchlist", async (c) => {
  const body = z
    .array(WatchItemSchema.extend({ id: z.string().optional() }))
    .max(50)
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json(bad("invalid watchlist"), 400);
  const watchlist = body.data.map((w) => ({ ...w, id: w.id ?? newId() }));
  const device = await store.upsertDevice(c.req.param("id"), { watchlist });
  // Check right away so the user sees matches immediately.
  void checkDevice(device).catch(() => {});
  return c.json(watchlist);
});

api.get("/v1/devices/:id/alerts", async (c) => c.json((await store.getDevice(c.req.param("id")))?.alerts ?? []));

api.post("/v1/devices/:id/alerts/read", async (c) => {
  const d = await store.getDevice(c.req.param("id"));
  if (d) await store.upsertDevice(d.id, { alerts: d.alerts.map((a) => ({ ...a, read: true })) });
  return c.json({ ok: true });
});
