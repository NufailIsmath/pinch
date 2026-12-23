import { fail } from "../lib/http.js";
import { createHash } from "node:crypto";
import { Hono, type Context } from "hono";
import { storeKey, today } from "../business/stats.js";
import { netHash } from "../lib/net.js";
import { config } from "../config.js";
import { endedByCommunity, withCommunity } from "../community.js";
import { esc, page } from "../lib/html.js";
import { store } from "../store.js";
import type { Offer } from "../types.js";
import { CARD_SIZE, daysLeftOf, endsLabel, priceLine, renderCard } from "./card.js";

/**
 * Shared deals. The app asks for a link; the link is a small public page whose
 * Open Graph tags make WhatsApp show a rich preview card. Opening it on a phone
 * with Pinch installed jumps straight to the offer.
 */
export const share = new Hono();

const ID = "{[A-Za-z0-9_-]{6,64}}";
export const shareUrl = (id: string) => `${config.publicUrl}/o/${id}`;

async function lookup(id: string) {
  const offer = (await store.findOffer(id)) ?? (await store.getShare(id));
  return offer && !(await store.hiddenOffers([id])).has(id) ? offer : undefined;
}

/** Apps that fetch a link to draw its preview are not shoppers. */
const PREVIEW_BOTS = /bot|crawl|spider|facebookexternalhit|whatsapp\/|preview|curl|wget/i;

/** A shared link opened in a browser counts once a day in the shop's totals. */
async function countView(c: Context, offer: Offer) {
  const net = netHash(c);
  if (!net || PREVIEW_BOTS.test(c.req.header("user-agent") ?? "")) return;
  const day = today();
  const actor = createHash("sha256").update(`${day}:web:${net}`).digest("base64url").slice(0, 22);
  await store.addEvent({ offerId: offer.id, kind: "view", actor, day, store: storeKey(offer.storeName), title: offer.title });
}

/** Keep a copy and return the link plus ready-made text for the message. */
share.post(`/v1/offers/:id${ID}/share`, async (c) => {
  const offer = await lookup(c.req.param("id"));
  if (!offer) throw fail(404, "not found");
  await store.putShare(offer);
  const url = shareUrl(offer.id);
  const bits = [`${offer.discountText} at ${offer.storeName}`, offer.title, offer.promoCode ? `Code: ${offer.promoCode}` : null, endsLabel(offer)];
  return c.json({ url, text: `${bits.filter(Boolean).join("\n")}\n${url}` });
});

share.get(`/o/:id${ID}/card.png`, async (c) => {
  const offer = await lookup(c.req.param("id"));
  if (!offer) return c.text("not found", 404);
  const png = await renderCard(offer);
  return c.body(new Uint8Array(png), 200, { "content-type": "image/png", "cache-control": "public, max-age=3600" });
});

share.get(`/o/:id${ID}`, async (c) => {
  const found = await lookup(c.req.param("id"));
  if (!found) {
    return c.html(page("Deal not found", `<h1>This deal is gone<i>.</i></h1><p>It may have ended or been removed by the store.</p>`), 404);
  }
  await countView(c, found);
  const [offer] = (await withCommunity([found], { keepEnded: true })) as [Offer];
  const ended = (daysLeftOf(offer) ?? 0) < 0 || endedByCommunity(offer.community);
  const ends = endsLabel(offer);
  const price = priceLine(offer);
  const url = shareUrl(offer.id);
  const img = `${url}/card.png`;
  const title = `${offer.discountText} at ${offer.storeName}`;
  const description = [offer.title, ends, offer.storeAddress].filter(Boolean).join(" · ");
  const directions =
    offer.lat != null && offer.lng != null
      ? `https://www.google.com/maps/dir/?api=1&destination=${offer.lat},${offer.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${offer.storeName} ${offer.storeAddress ?? ""}`.trim())}`;

  const head = `
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Pinch">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:width" content="${CARD_SIZE.width}">
<meta property="og:image:height" content="${CARD_SIZE.height}">
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<style>
  .card{width:100%;height:auto;aspect-ratio:1200/630;border-radius:20px;border:1px solid rgba(127,127,127,.2);margin:0 0 24px}
  .row{display:flex;gap:12px;flex-wrap:wrap}.row a.btn{margin-top:8px}
  a.btn.ghost{background:transparent;color:var(--ink);border:1px solid rgba(127,127,127,.35)}
  h1{line-height:1.15}
  small a{color:inherit}
  .code{display:inline-block;border:2px dashed var(--accent);color:var(--accent);font-weight:700;letter-spacing:.12em;padding:6px 14px;border-radius:12px;margin:0 0 16px}
  .ended{color:var(--accent);font-weight:600}
</style>`;

  const body = `
<img class="card" src="${esc(img)}" alt="${esc(title)}" width="${CARD_SIZE.width}" height="${CARD_SIZE.height}">
<h1>${esc(offer.title)}</h1>
<p>${esc(offer.storeName)}${offer.storeAddress ? ` · ${esc(offer.storeAddress)}` : ""}</p>
${ended ? `<p class="ended">Shoppers say this deal has ended.</p>` : ends ? `<p>${esc(ends)}${price ? ` · ${esc(price.now)}` : ""}</p>` : ""}
${offer.cards?.length ? `<p><b>Only with ${esc(offer.cards.join(" / "))} cards.</b></p>` : ""}
${offer.promoCode ? `<div class="code">${esc(offer.promoCode)}</div>` : ""}
<div class="row">
  <a class="btn" href="pinch://offer/${esc(offer.id)}">Open in Pinch</a>
  <a class="btn ghost" href="${esc(directions)}">Directions</a>
</div>
<small>Found automatically by Pinch from <a href="${esc(offer.sourceUrl)}" rel="nofollow noopener">the original post</a>. Check the terms with the store.</small>`;

  return c.html(page(title, body, head));
});
