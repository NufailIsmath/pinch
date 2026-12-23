import { fail } from "../lib/http.js";
import { Hono } from "hono";
import { config } from "../config.js";
import { drainJobs } from "../jobs/worker.js";
import { store } from "../store.js";
import type { Inbound } from "./bot.js";
import { validSignature, whatsappEnabled } from "./client.js";

export const whatsapp = new Hono();

/** Resolves once every queued message has been handled (tests). */
export const idle = () => drainJobs();

// Meta's one-time verification when you register the webhook.
whatsapp.get("/v1/whatsapp/webhook", (c) => {
  const q = c.req.query();
  const ok = q["hub.mode"] === "subscribe" && config.whatsapp.verifyToken && q["hub.verify_token"] === config.whatsapp.verifyToken;
  return ok ? c.text(q["hub.challenge"] ?? "") : c.text("forbidden", 403);
});

whatsapp.post("/v1/whatsapp/webhook", async (c) => {
  if (!whatsappEnabled()) throw fail(503, "WhatsApp is not configured");
  const raw = await c.req.text();
  if (!validSignature(raw, c.req.header("x-hub-signature-256"))) throw fail(401, "bad signature");
  type Body = { entry?: { changes?: { value?: { metadata?: { phone_number_id?: string }; messages?: Inbound[] } }[] }[] };
  let body: Body;
  try {
    body = JSON.parse(raw) as Body;
  } catch {
    throw fail(400, "bad body");
  }
  for (const { value } of body.entry?.flatMap((e) => e.changes ?? []) ?? []) {
    if (value?.metadata?.phone_number_id !== config.whatsapp.phoneNumberId) continue;
    for (const msg of value.messages ?? []) {
      // Meta retries deliveries; the queue ignores one it already has, the counter one already done.
      if (await store.count(`wa-seen:${msg.id}`, 86_400_000, 0)) continue;
      // One chat's messages run in order, so "watch x" then a location can't overtake each other.
      await store.enqueue({ key: `wa:${msg.id}`, kind: "whatsapp", payload: msg, group: `wa:${msg.from}` });
      await store.count(`wa-seen:${msg.id}`, 86_400_000);
    }
  }
  // Answer straight away; replies are sent as their own requests.
  return c.json({ ok: true });
});
