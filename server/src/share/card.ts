import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import { formatMoney } from "../lib/currency.js";
import type { Offer } from "../types.js";

/**
 * The link-preview image WhatsApp (and iMessage, Telegram, X…) shows for a shared deal.
 * 1200×630, same three tones as the app: ink, canvas, and orange for the deal itself.
 */

const W = 1200;
const H = 630;
const INK = "#111111";
const MUTED = "rgba(17,17,17,0.55)";
const ACCENT = "#FF5A1F";
const PAD_X = 72;
const PAD_Y = 64;
const INNER = W - PAD_X * 2;

const require = createRequire(import.meta.url);
const fontFile = (subset: string, weight: number) =>
  readFileSync(require.resolve(`@fontsource/inter/files/inter-${subset}-${weight}-normal.woff`));

let fonts: { name: string; data: Buffer; weight: 400 | 600 | 700 | 800; style: "normal" }[] | null = null;
const loadFonts = () =>
  (fonts ??= (["latin", "latin-ext"] as const).flatMap((subset) =>
    ([400, 700, 800] as const).map((weight) => ({ name: "Inter", data: fontFile(subset, weight), weight, style: "normal" as const })),
  ));

type Node = { type: string; props: { style?: Record<string, unknown>; children?: unknown } };
const h = (style: Record<string, unknown>, children?: unknown): Node => ({ type: "div", props: { style: { display: "flex", ...style }, children } });

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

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
  if (o.price == null || !o.currency) return null;
  return { now: formatMoney(o.price, o.currency), was: o.originalPrice != null ? formatMoney(o.originalPrice, o.currency) : null };
};

function layout(o: Offer): Node {
  const ends = endsLabel(o);
  const urgent = (daysLeftOf(o) ?? 99) <= 1;
  const price = priceLine(o);
  // Long badges ("FREE DELIVERY OVER RS 9,000") get smaller type so they stay on one or two lines.
  const badge = clip(o.discountText.toUpperCase(), 40);
  const badgeSize = badge.length <= 10 ? 132 : badge.length <= 18 ? 104 : 76;

  return h(
    { width: W, height: H, background: "#FFFFFF", color: INK, fontFamily: "Inter", padding: `${PAD_Y}px ${PAD_X}px`, flexDirection: "column", boxSizing: "border-box" },
    [
      h({ width: INNER, fontSize: 26, fontWeight: 700, color: MUTED, letterSpacing: 2, textTransform: "uppercase" }, clip(o.storeName, 48)),
      h({ width: INNER, flexWrap: "wrap", fontSize: badgeSize, fontWeight: 800, color: ACCENT, letterSpacing: -3, lineHeight: 1.02, marginTop: 18 }, badge),
      h({ width: INNER, flexWrap: "wrap", fontSize: 46, fontWeight: 700, letterSpacing: -1, lineHeight: 1.18, marginTop: 20 }, clip(o.title, 70)),
      h({ flexGrow: 1 }),
      h({ width: INNER, alignItems: "flex-end", justifyContent: "space-between" }, [
        h({ alignItems: "center", gap: 18 }, [
          price ? h({ fontSize: 40, fontWeight: 800 }, price.now) : null,
          price?.was ? h({ fontSize: 30, color: MUTED, textDecoration: "line-through" }, price.was) : null,
          o.promoCode
            ? h({ fontSize: 26, fontWeight: 700, letterSpacing: 3, border: `3px dashed ${ACCENT}`, color: ACCENT, padding: "8px 18px", borderRadius: 14 }, `CODE ${clip(o.promoCode, 16)}`)
            : null,
          !price && !o.promoCode && ends ? h({ fontSize: 30, fontWeight: 700, color: urgent ? ACCENT : MUTED }, ends) : null,
        ].filter(Boolean)),
        h({ flexDirection: "column", alignItems: "flex-end" }, [
          (price || o.promoCode) && ends ? h({ fontSize: 26, fontWeight: 700, color: urgent ? ACCENT : MUTED, marginBottom: 10 }, ends) : null,
          h({ fontSize: 40, fontWeight: 800, letterSpacing: -1.5 }, [h({}, "pinch"), h({ color: ACCENT }, ".")]),
        ].filter(Boolean)),
      ]),
    ],
  );
}

const cache = new Map<string, Buffer>();

/** PNG for an offer's link preview. Cached per offer (and its content). */
export async function renderCard(o: Offer): Promise<Buffer> {
  const key = `${o.id}|${o.discountText}|${o.title}|${o.price}|${o.promoCode}|${o.validUntil}|${endsLabel(o)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const svg = await satori(layout(o) as never, { width: W, height: H, fonts: loadFonts() });
  const png = new Resvg(svg, { fitTo: { mode: "width", value: W } }).render().asPng();
  if (cache.size >= 300) cache.delete(cache.keys().next().value!);
  cache.set(key, png);
  return png;
}

export const CARD_SIZE = { width: W, height: H };
