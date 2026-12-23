import { Hono } from "hono";
import { config } from "../config.js";
import { handle, type Inbound } from "./bot.js";
import { validSignature, whatsappEnabled } from "./client.js";

export const whatsapp = new Hono();

/** Meta retries deliveries, so remember what we've handled. */
const seen = new Set<string>();
/** One message at a time per chat, so "watch x" then a location can't overtake each other. */
const queues = new Map<string, Promise<void>>();

function enqueue(msg: Inbound) {
  const next = (queues.get(msg.from) ?? Promise.resolve())
    .then(() => handle(msg))
    .catch((err) => console.warn("[whatsapp] could not handle a message", err))
    .finally(() => {
      if (queues.get(msg.from) === next) queues.delete(msg.from);
    });
  queues.set(msg.from, next);
}

/** Resolves once every queued message has been handled (tests and shutdown). */
export const idle = () => Promise.all([...queues.values()]);

// Meta's one-time verification when you register the webhook.
whatsapp.get("/v1/whatsapp/webhook", (c) => {
  const q = c.req.query();
  const ok = q["hub.mode"] === "subscribe" && config.whatsapp.verifyToken && q["hub.verify_token"] === config.whatsapp.verifyToken;
  return ok ? c.text(q["hub.challenge"] ?? "") : c.text("forbidden", 403);
});

whatsapp.post("/v1/whatsapp/webhook", async (c) => {
  if (!whatsappEnabled()) return c.json({ error: "WhatsApp is not configured" }, 503);
  const raw = await c.req.text();
  if (!validSignature(raw, c.req.header("x-hub-signature-256"))) return c.json({ error: "bad signature" }, 401);
  type Body = { entry?: { changes?: { value?: { metadata?: { phone_number_id?: string }; messages?: Inbound[] } }[] }[] };
  let body: Body;
  try {
    body = JSON.parse(raw) as Body;
  } catch {
    return c.json({ error: "bad body" }, 400);
  }
  for (const { value } of body.entry?.flatMap((e) => e.changes ?? []) ?? []) {
    if (value?.metadata?.phone_number_id !== config.whatsapp.phoneNumberId) continue;
    for (const msg of value.messages ?? []) {
      if (seen.has(msg.id)) continue;
      seen.add(msg.id);
      if (seen.size > 5000) seen.delete(seen.values().next().value!);
      enqueue(msg);
    }
  }
  // Answer straight away; replies are sent as their own requests.
  return c.json({ ok: true });
});
