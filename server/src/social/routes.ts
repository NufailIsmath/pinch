import { createHash, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import { config, socialEnabled } from "../config.js";
import { fromFacebookHours } from "../lib/hours.js";
import { store } from "../store.js";
import { CategorySchema, type Category } from "../types.js";
import { graph, GraphError } from "./graph.js";
import { accountId, follow, pollAccount, publicAccount } from "./ingest.js";
import { facebookPage } from "./platforms.js";
import { parseSignedRequest, seal, signState, verifyState, verifyWebhookSignature } from "./secrets.js";

export const social = new Hono();

const SCOPES = ["pages_show_list", "pages_read_engagement", "instagram_basic"];
const redirectUri = () => `${config.publicUrl}/v1/social/callback`;

/** Map a Facebook Page category ("Pizza place", "Grocery Store") onto Pinch's. */
export function categoryFromPage(text: string | undefined): Category | null {
  const t = (text ?? "").toLowerCase();
  const rules: [RegExp, Category][] = [
    [/caf[eé]|coffee|tea|bakery|dessert/, "cafes"],
    [/restaurant|pizza|burger|food|grill|diner|bar\b|pub|kitchen|bistro|eatery/, "restaurants"],
    [/grocery|supermarket|market|convenience/, "groceries"],
    [/pharmac|drug|chemist/, "pharmacy"],
    [/cloth|fashion|apparel|shoe|boutique/, "fashion"],
    [/electronic|phone|computer|appliance/, "electronics"],
    [/salon|spa|beauty|cosmetic|barber/, "beauty"],
    [/gas station|fuel|petrol/, "fuel"],
    [/cinema|movie|theat|club|entertainment|event|bowling/, "entertainment"],
  ];
  const hit = rules.find(([re]) => re.test(t));
  const cat = hit ? CategorySchema.safeParse(hit[1]) : null;
  return cat?.success ? cat.data : null;
}

const page = (title: string, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Pinch</title>
<style>
  :root{color-scheme:light dark;--ink:#111;--canvas:#fff;--muted:rgba(17,17,17,.6);--accent:#FF5A1F}
  @media (prefers-color-scheme:dark){:root{--ink:#fff;--canvas:#000;--muted:rgba(255,255,255,.6)}}
  body{margin:0;background:var(--canvas);color:var(--ink);font:17px/1.5 -apple-system,system-ui,Segoe UI,Roboto,sans-serif}
  main{max-width:560px;margin:0 auto;padding:72px 24px}
  h1{font-size:40px;letter-spacing:-.02em;margin:0 0 8px}h1 i{color:var(--accent);font-style:normal}
  p{color:var(--muted);margin:0 0 16px}ul{padding-left:20px;color:var(--muted)}li{margin:6px 0}
  a.btn{display:inline-block;margin-top:16px;background:var(--ink);color:var(--canvas);padding:16px 28px;border-radius:999px;text-decoration:none;font-weight:600}
  small{display:block;margin-top:32px;color:var(--muted)}
</style></head><body><main>${body}</main></body></html>`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Landing page for businesses: one button to connect their Page and Instagram. */
social.get("/business", (c) =>
  c.html(
    page(
      "For businesses",
      `<h1>pinch<i>.</i> for business</h1>
       <p>Post your offers on Facebook or Instagram like you already do. Pinch shows them to shoppers nearby, the moment they go live.</p>
       <ul><li>Nothing new to learn or upload</li><li>Shoppers who follow your store get a notification</li><li>Read-only: Pinch never posts or messages for you</li></ul>
       ${socialEnabled.connect ? `<a class="btn" href="/v1/social/connect">Connect with Facebook</a>` : `<p><b>Connecting is not set up on this server yet.</b></p>`}
       <small>Pinch reads your Page's posts and your linked Instagram professional account's posts. You can disconnect at any time from Facebook settings, and your data is deleted.</small>`,
    ),
  ),
);

social.get("/v1/social/connect", (c) => {
  if (!socialEnabled.connect) return c.json({ error: "Social connect is not configured" }, 503);
  const url = new URL(`https://www.facebook.com/${config.meta.graphVersion}/dialog/oauth`);
  url.searchParams.set("client_id", config.meta.appId);
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("state", signState());
  url.searchParams.set("scope", SCOPES.join(","));
  url.searchParams.set("response_type", "code");
  return c.redirect(url.toString());
});

type PageAccount = {
  id: string;
  name: string;
  access_token: string;
  category?: string;
  username?: string;
  instagram_business_account?: { id: string; username?: string; name?: string };
};

social.get("/v1/social/callback", async (c) => {
  if (!socialEnabled.connect) return c.json({ error: "Social connect is not configured" }, 503);
  const { code, state, error_description } = c.req.query();
  if (!code) return c.html(page("Not connected", `<h1>Not connected</h1><p>${esc(error_description ?? "You cancelled the connection.")}</p><a class="btn" href="/business">Try again</a>`), 400);
  if (!state || !verifyState(state)) return c.html(page("Link expired", `<h1>That link expired</h1><a class="btn" href="/business">Start again</a>`), 400);

  try {
    const cred = { client_id: config.meta.appId, client_secret: config.meta.appSecret };
    const short = await graph<{ access_token: string }>("oauth/access_token", { ...cred, redirect_uri: redirectUri(), code }, "");
    const long = await graph<{ access_token: string }>(
      "oauth/access_token",
      { ...cred, grant_type: "fb_exchange_token", fb_exchange_token: short.access_token },
      "",
    );
    const me = await graph<{ id: string }>("me", { fields: "id" }, long.access_token);
    // Page tokens obtained from a long-lived user token do not expire.
    const pages = await graph<{ data: PageAccount[] }>(
      "me/accounts",
      { fields: "id,name,access_token,category,username,instagram_business_account{id,username,name}", limit: 100 },
      long.access_token,
    );

    const connected: string[] = [];
    for (const p of pages.data) {
      const info = await facebookPage(p.id, p.access_token).catch(() => null);
      const loc = info?.location;
      const address = loc ? [loc.street, loc.city, loc.country].filter(Boolean).join(", ") || null : null;
      const common = {
        name: p.name,
        category: categoryFromPage(p.category),
        lat: loc?.latitude ?? null,
        lng: loc?.longitude ?? null,
        address,
        hours: fromFacebookHours(info?.hours),
        origin: "connected" as const,
        token: seal(p.access_token),
        ownerUserId: me.id,
      };
      const fb = await follow({ ...common, platform: "facebook", handle: p.id });
      connected.push(p.name);
      // New posts arrive by webhook instead of waiting for the next poll.
      await graph(`${p.id}/subscribed_apps`, { subscribed_fields: "feed" }, p.access_token, { method: "POST" }).catch((e) =>
        console.warn(`[social] webhook subscribe failed for ${p.id}:`, (e as Error).message),
      );
      void pollAccount(fb).catch(() => {});

      const ig = p.instagram_business_account;
      if (ig?.username) {
        const acc = await follow({ ...common, platform: "instagram", handle: ig.username, igUserId: ig.id });
        connected.push(`@${ig.username}`);
        void pollAccount(acc).catch(() => {});
      }
    }

    if (!connected.length) {
      return c.html(page("No Pages found", `<h1>No Pages found</h1><p>Pinch connects through a Facebook Page you manage. Make sure you picked at least one Page.</p><a class="btn" href="/v1/social/connect">Try again</a>`));
    }
    return c.html(
      page("Connected", `<h1>You're live<i>.</i></h1><p>Pinch is now reading offers from ${connected.map(esc).join(", ")}. New posts show up for shoppers nearby within minutes.</p>`),
    );
  } catch (err) {
    console.warn("[social] connect failed:", err instanceof GraphError ? `${err.code} ${err.message}` : err);
    return c.html(page("Something went wrong", `<h1>Something went wrong</h1><p>Facebook didn't complete the connection. Please try again.</p><a class="btn" href="/v1/social/connect">Try again</a>`), 502);
  }
});

/* ---------- Webhooks: new Page posts ---------- */

social.get("/v1/social/webhook", (c) => {
  const q = c.req.query();
  if (q["hub.mode"] === "subscribe" && config.meta.webhookVerifyToken && q["hub.verify_token"] === config.meta.webhookVerifyToken) {
    return c.text(q["hub.challenge"] ?? "");
  }
  return c.text("forbidden", 403);
});

const pending = new Map<string, NodeJS.Timeout>();
/** Several edits arrive in bursts; poll once, a minute after the last one. */
function schedulePoll(id: string) {
  clearTimeout(pending.get(id));
  pending.set(
    id,
    setTimeout(() => {
      pending.delete(id);
      void store
        .getSocial(id)
        .then((acc) => acc && pollAccount(acc))
        .catch(() => {});
    }, 60_000),
  );
}

type WebhookBody = {
  object?: string;
  entry?: { id: string; changes?: { field: string; value?: { item?: string; verb?: string } }[] }[];
};

social.post("/v1/social/webhook", async (c) => {
  const raw = await c.req.text();
  if (!verifyWebhookSignature(raw, c.req.header("x-hub-signature-256"))) return c.text("bad signature", 401);
  let body: WebhookBody;
  try {
    body = JSON.parse(raw);
  } catch {
    return c.text("bad json", 400);
  }
  if (body.object === "page") {
    for (const e of body.entry ?? []) {
      const relevant = (e.changes ?? []).some(
        (ch) => ch.field === "feed" && ["post", "status", "photo", "video", "share"].includes(ch.value?.item ?? "") && ch.value?.verb !== "remove",
      );
      const id = accountId("facebook", e.id);
      if (relevant && (await store.getSocial(id))) schedulePoll(id);
    }
  }
  // Always 200 quickly, or Meta retries and eventually disables the subscription.
  return c.text("ok");
});

/* ---------- Required by Meta: deauthorize + data deletion ---------- */

async function signedUser(c: { req: { parseBody: () => Promise<Record<string, unknown>> } }) {
  const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
  const signed = typeof form.signed_request === "string" ? form.signed_request : "";
  return parseSignedRequest(signed)?.user_id ?? null;
}

/** The business removed Pinch in Facebook settings: drop its tokens, stop reading private sources. */
social.post("/v1/social/deauthorize", async (c) => {
  const userId = await signedUser(c);
  if (!userId) return c.text("bad request", 400);
  for (const a of await store.allSocial()) {
    if (a.ownerUserId !== userId) continue;
    await store.patchSocial(a.id, { token: null, igUserId: a.platform === "instagram" ? null : a.igUserId, ownerUserId: null, origin: "discovered" });
  }
  return c.text("ok");
});

/** "Delete my data": remove every account the user connected, with its offers. */
social.post("/v1/social/data-deletion", async (c) => {
  const userId = await signedUser(c);
  if (!userId) return c.text("bad request", 400);
  for (const a of await store.allSocial()) if (a.ownerUserId === userId) await store.removeSocial(a.id);
  const code = createHash("sha256").update(`${userId}:${Date.now()}`).digest("hex").slice(0, 16);
  return c.json({ url: `${config.publicUrl}/v1/social/data-deletion/${code}`, confirmation_code: code });
});

social.get("/v1/social/data-deletion/:code", (c) =>
  c.html(page("Data deleted", `<h1>Data deleted</h1><p>Request ${esc(c.req.param("code"))}: every account you connected and the offers read from it have been removed from Pinch.</p>`)),
);

/* ---------- Admin: follow accounts by hand ---------- */

function isAdmin(header: string | undefined) {
  if (!config.adminToken || !header?.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(config.adminToken);
  return a.length === b.length && timingSafeEqual(a, b);
}

social.use("/v1/social/accounts/*", async (c, next) => (isAdmin(c.req.header("authorization")) ? next() : c.json({ error: "unauthorized" }, 401)));
social.use("/v1/social/accounts", async (c, next) => (isAdmin(c.req.header("authorization")) ? next() : c.json({ error: "unauthorized" }, 401)));

social.get("/v1/social/accounts", async (c) => c.json((await store.allSocial()).map(publicAccount)));

const FollowBody = z.object({
  platform: z.enum(["instagram", "facebook"]),
  handle: z.string().regex(/^@?[A-Za-z0-9._\-]{1,80}$/),
  name: z.string().min(1).max(120),
  category: CategorySchema.nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  address: z.string().max(200).nullable().optional(),
});

social.post("/v1/social/accounts", async (c) => {
  const body = FollowBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? "invalid body" }, 400);
  const acc = await follow({ ...body.data, origin: "manual" });
  const found = await pollAccount(acc).catch(() => []);
  return c.json({ account: publicAccount((await store.getSocial(acc.id))!), newOffers: found.length }, 201);
});

social.post("/v1/social/accounts/:id/poll", async (c) => {
  const acc = await store.getSocial(c.req.param("id"));
  if (!acc) return c.json({ error: "not found" }, 404);
  const found = await pollAccount({ ...acc, lastPolledAt: null });
  return c.json({ account: publicAccount((await store.getSocial(acc.id))!), newOffers: found.length });
});

social.delete("/v1/social/accounts/:id", async (c) => {
  if (!(await store.getSocial(c.req.param("id")))) return c.json({ error: "not found" }, 404);
  await store.removeSocial(c.req.param("id"));
  return c.json({ ok: true });
});
