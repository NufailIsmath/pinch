import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import { optionalAuth, type OptionalAuthEnv } from "../auth/middleware.js";
import { config } from "../config.js";
import { fail } from "../lib/http.js";
import { store } from "../store.js";
import { billingEnabled, isPro, LIMITS, searchesUsed, unlimited } from "./plan.js";

export const billing = new Hono<OptionalAuthEnv>();

/** What the caller's plan allows. The app draws its locks from this. */
billing.get("/v1/plan", optionalAuth, async (c) => {
  const user = c.get("user");
  const device = c.req.header("x-device-id");
  const who = user ? `user:${user.id}` : device ? `device:${device}` : null;
  return c.json({
    billing: billingEnabled(),
    pro: isPro(user),
    proUntil: user?.proUntil ?? null,
    limits: unlimited(user) ? null : LIMITS,
    searchesLeft: unlimited(user) || !who ? null : Math.max(0, LIMITS.aiSearchesPerDay - (await searchesUsed(who))),
  });
});

const Event = z.object({
  event: z.object({
    type: z.string(),
    app_user_id: z.string(),
    event_timestamp_ms: z.number(),
    expiration_at_ms: z.number().nullable().optional(),
    grace_period_expiration_at_ms: z.number().nullable().optional(),
    entitlement_ids: z.array(z.string()).nullable().optional(),
    transferred_from: z.array(z.string()).optional(),
    transferred_to: z.array(z.string()).optional(),
  }).partial({ app_user_id: true }),
});

/** A lifetime or otherwise open-ended purchase. */
const FOREVER = "9999-01-01T00:00:00.000Z";

/**
 * RevenueCat tells the server about purchases, renewals and expiry. Set the same value
 * as REVENUECAT_WEBHOOK_SECRET in the webhook's Authorization header in RevenueCat.
 */
billing.post("/v1/webhooks/revenuecat", async (c) => {
  const given = Buffer.from((c.req.header("authorization") ?? "").replace(/^Bearer /, ""));
  const want = Buffer.from(config.revenuecat.webhookSecret);
  if (!want.length || given.length !== want.length || !timingSafeEqual(given, want)) throw fail(401, "unauthorized");
  const body = Event.safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw fail(400, "bad event");
  const e = body.data.event;
  const at = e.event_timestamp_ms;

  if (e.type === "TRANSFER") {
    // A restore on another account moves the purchase there.
    let until: string | null = null;
    for (const id of e.transferred_from ?? []) {
      const from = (await store.findByAuthId(id))?.proUntil ?? (await store.takeTemp<string>(`pro:${id}`));
      if (from && (!until || from > until)) until = from;
      await store.setPro(id, null, at);
    }
    for (const id of e.transferred_to ?? []) if (until) await store.setPro(id, until, at);
    return c.json({ ok: true });
  }
  if (!e.app_user_id || !e.entitlement_ids?.includes(config.revenuecat.entitlement)) return c.json({ ok: true });
  // CANCELLATION only stops renewal; access lasts until expiration_at_ms, like every other event.
  // While the store retries a failed renewal, access lasts to the end of the grace period.
  const ends = Math.max(e.expiration_at_ms ?? 0, e.grace_period_expiration_at_ms ?? 0);
  const until = ends ? new Date(ends).toISOString() : e.type === "EXPIRATION" ? null : FOREVER;
  await store.setPro(e.app_user_id, until, at);
  return c.json({ ok: true });
});
