import { Hono } from "hono";
import { z } from "zod";
import { parseIntent } from "./ai/intent.js";
import { localCurrency } from "./lib/currency.js";
import { checkDevice } from "./jobs/hunter.js";
import { newId } from "./lib/id.js";
import { offersFor, searchByIntent } from "./sources/offers.js";
import { currentUser } from "./auth/routes.js";
import { store } from "./store.js";
import { config } from "./config.js";
import { CategorySchema, GeoSchema, WatchItemSchema, type Category } from "./types.js";

export const api = new Hono();

const bad = (msg: string) => ({ error: msg });

api.get("/health", (c) => c.json({ ok: true, mode: config.aiEnabled ? "live" : "demo", provider: config.aiProvider }));

/** Natural-language / voice assistant: "find me grocery deals" -> offers. */
api.post("/v1/assistant", async (c) => {
  const body = z
    .object({ text: z.string().min(1).max(500), location: GeoSchema, radiusKm: z.number().min(0.5).max(50).optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json(bad("text and location are required"), 400);
  const { text, location, radiusKm = 5 } = body.data;
  const intent = await parseIntent(text, radiusKm, localCurrency(location));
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
  const offer = await store.findOffer(c.req.param("id"));
  return offer ? c.json(offer) : c.json(bad("not found"), 404);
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
