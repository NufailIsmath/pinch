import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, GlobalFonts, type SKRSContext2D } from "@napi-rs/canvas";
import { formatMoney } from "../lib/currency.js";
import type { Offer } from "../types.js";

/**
 * The link-preview image WhatsApp (and iMessage, Telegram, X…) shows for a shared deal.
 * 1200×630, same three tones as the app: ink, canvas, and orange for the deal itself.
 *
 * Drawn with Skia, whose text goes through HarfBuzz, so Sinhala and Tamil are shaped
 * properly (vowel signs placed around letters, letters joined). Fonts ship in
 * assets/fonts (OFL): Inter, Noto Sans Sinhala, Noto Sans Tamil. Each character falls
 * back through that list, keeping its weight.
 */

const W = 1200;
const H = 630;
const INK = "#111111";
const MUTED = "#7A7A7A";
const ACCENT = "#FF5A1F";
const PAD_X = 72;
const PAD_Y = 64;
const INNER = W - PAD_X * 2;

const FONT_DIR = fileURLToPath(new URL("../../assets/fonts/", import.meta.url));
let fontsLoaded = false;
function loadFonts() {
  if (fontsLoaded) return;
  for (const f of readdirSync(FONT_DIR).filter((x) => x.endsWith(".ttf"))) GlobalFonts.registerFromPath(join(FONT_DIR, f));
  fontsLoaded = true;
}
const FAMILIES = `Inter, "Noto Sans Sinhala", "Noto Sans Tamil"`;

const INDIC = /[\u0B80-\u0BFF\u0D80-\u0DFF]/;
const hasIndic = (s: string) => INDIC.test(s);

type Style = { size: number; weight: 400 | 700 | 800; fill?: string; tracking?: number };

/** Set the font for a piece of text. Letter-spacing would break Indic shaping, so it's Latin-only. */
function use(ctx: SKRSContext2D, text: string, st: Style) {
  ctx.font = `${st.weight} ${st.size}px ${FAMILIES}`;
  ctx.letterSpacing = st.tracking && !hasIndic(text) ? `${st.tracking}px` : "0px";
  ctx.fillStyle = st.fill ?? INK;
}

function measure(ctx: SKRSContext2D, text: string, st: Style) {
  use(ctx, text, st);
  return ctx.measureText(text).width;
}

function draw(ctx: SKRSContext2D, text: string, x: number, y: number, st: Style, align: "left" | "right" = "left") {
  use(ctx, text, st);
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  ctx.textAlign = "left";
}

const graphemes = (s: string) => [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)].map((g) => g.segment);

/** Shorten to fit, never splitting a letter from its vowel signs. */
function ellipsize(ctx: SKRSContext2D, text: string, st: Style, max: number) {
  if (measure(ctx, text, st) <= max) return text;
  const g = graphemes(text);
  let lo = 0;
  let hi = g.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(ctx, `${g.slice(0, mid).join("").trimEnd()}…`, st) <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${g.slice(0, lo).join("").trimEnd()}…`;
}

/** Greedy word wrap on shaped widths; the last line ends in "…" if there's more. */
export function wrap(ctx: SKRSContext2D, text: string, st: Style, max: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  let i = 0;
  for (; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (measure(ctx, next, st) <= max) {
      line = next;
      continue;
    }
    if (!line) {
      // One word wider than the whole line.
      line = words[i];
      continue;
    }
    lines.push(line);
    line = words[i];
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && line) {
    lines.push(line);
    i = words.length;
  }
  const last = lines.length - 1;
  const leftover = i < words.length ? ` ${words.slice(i).join(" ")}` : "";
  if (leftover || measure(ctx, lines[last] ?? "", st) > max) lines[last] = ellipsize(ctx, `${lines[last]}${leftover}`, st, max);
  return lines;
}

/* ---------- Offer details ---------- */

export function daysLeftOf(o: Pick<Offer, "validUntil">, now = Date.now()): number | null {
  if (!o.validUntil) return null;
  const end = Date.parse(`${o.validUntil}T23:59:59`);
  return Number.isNaN(end) ? null : Math.floor((end - now) / 86_400_000);
}

export function endsLabel(o: Pick<Offer, "validUntil">, now = Date.now()): string | null {
  const d = daysLeftOf(o, now);
  if (d == null) return null;
  if (d < 0) return "Ended";
  if (d === 0) return "Ends today";
  if (d === 1) return "Ends tomorrow";
  if (d <= 14) return `Ends in ${d} days`;
  return `Until ${new Date(`${o.validUntil}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

export const priceLine = (o: Offer) => {
  if (o.price == null || !o.currencyCode) return null;
  return { now: formatMoney(o.price, o.currencyCode), was: o.originalPrice != null ? formatMoney(o.originalPrice, o.currencyCode) : null };
};

/* ---------- Layout ---------- */

/** Ascent and line height as a share of font size; Sinhala and Tamil need more room. */
const metrics = (text: string) => (hasIndic(text) ? { ascent: 0.95, lh: 1.42 } : { ascent: 0.76, lh: 1.1 });

function paint(ctx: SKRSContext2D, o: Offer) {
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  let y = PAD_Y;

  // Store
  const storeSt: Style = { size: 26, weight: 700, fill: MUTED, tracking: 2 };
  const store = hasIndic(o.storeName) ? o.storeName : o.storeName.toUpperCase();
  y += 26;
  draw(ctx, ellipsize(ctx, store, storeSt, INNER), PAD_X, y, storeSt);

  // The deal, as big as it fits on one line; otherwise smaller, over two.
  const badge = hasIndic(o.discountText) ? o.discountText : o.discountText.toUpperCase();
  const bm = metrics(badge);
  let badgeSt: Style = { size: 72, weight: 800, fill: ACCENT, tracking: -2 };
  let badgeLines: string[] = [];
  for (const size of [132, 112, 96, 84, 72]) {
    const st: Style = { size, weight: 800, fill: ACCENT, tracking: size > 100 ? -4 : -2 };
    if (measure(ctx, badge, st) <= INNER) {
      badgeSt = st;
      badgeLines = [badge];
      break;
    }
  }
  if (!badgeLines.length) badgeLines = wrap(ctx, badge, badgeSt, INNER, 2);
  y += 18;
  for (const [i, line] of badgeLines.entries()) {
    y += i === 0 ? badgeSt.size * bm.ascent : badgeSt.size * bm.lh;
    draw(ctx, line, PAD_X, Math.round(y), badgeSt);
  }

  // Title, in the room left above the bottom row.
  const tm = metrics(o.title);
  const titleSt: Style = { size: hasIndic(o.title) ? 40 : 46, weight: 700, tracking: -1 };
  const bottomTop = H - PAD_Y - 96;
  const lineH = titleSt.size * tm.lh;
  const firstBase = y + 34 + titleSt.size * tm.ascent;
  const room = Math.max(1, Math.min(3, Math.floor((bottomTop - firstBase) / lineH) + 1));
  for (const [i, line] of wrap(ctx, o.title, titleSt, INNER, room).entries()) {
    draw(ctx, line, PAD_X, Math.round(firstBase + i * lineH), titleSt);
  }

  // Bottom row: price, was-price and promo code on the left; end date and wordmark on the right.
  const base = H - PAD_Y - 4;
  const ends = endsLabel(o);
  const urgent = (daysLeftOf(o) ?? 99) <= 1;
  const price = priceLine(o);
  let x = PAD_X;
  if (price) {
    const st: Style = { size: 40, weight: 800, tracking: -1 };
    draw(ctx, price.now, x, base, st);
    x += measure(ctx, price.now, st) + 18;
    if (price.was) {
      const ws: Style = { size: 30, weight: 400, fill: MUTED };
      const ww = measure(ctx, price.was, ws);
      draw(ctx, price.was, x, base, ws);
      ctx.fillStyle = MUTED;
      ctx.fillRect(x, base - 11, ww, 2);
      x += ww + 22;
    }
  }
  if (o.promoCode) {
    const st: Style = { size: 26, weight: 700, fill: ACCENT, tracking: 3 };
    const label = `CODE ${o.promoCode.slice(0, 16)}`;
    const w = measure(ctx, label, st);
    const boxH = 50;
    const top = base - 14 - boxH / 2;
    ctx.save();
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.roundRect(x, top, w + 36, boxH, 14);
    ctx.stroke();
    ctx.restore();
    draw(ctx, label, x + 18, top + boxH / 2 + 9, st);
  }
  const endsSt: Style = { size: 26, weight: 700, fill: urgent ? ACCENT : MUTED };
  if (ends && !price && !o.promoCode) draw(ctx, ends, PAD_X, base - 6, { ...endsSt, size: 30 });
  else if (ends) draw(ctx, ends, W - PAD_X, base - 52, endsSt, "right");

  // Wordmark: "pinch" in ink, the full stop in orange.
  const markSt: Style = { size: 40, weight: 800, tracking: -1.5 };
  const dotW = measure(ctx, ".", markSt);
  draw(ctx, ".", W - PAD_X, base, { ...markSt, fill: ACCENT }, "right");
  draw(ctx, "pinch", W - PAD_X - dotW, base, markSt, "right");
}

const cache = new Map<string, Buffer>();

/** PNG for an offer's link preview. Cached per offer content. */
export async function renderCard(o: Offer): Promise<Buffer> {
  const key = `${o.id}|${o.storeName}|${o.discountText}|${o.title}|${o.price}|${o.originalPrice}|${o.promoCode}|${endsLabel(o)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  loadFonts();
  const canvas = createCanvas(W, H);
  paint(canvas.getContext("2d"), o);
  const png = await canvas.encode("png");
  if (cache.size >= 300) cache.delete(cache.keys().next().value!);
  cache.set(key, png);
  return png;
}

export const CARD_SIZE = { width: W, height: H };
