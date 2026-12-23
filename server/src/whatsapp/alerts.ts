import { config } from "../config.js";
import { shareUrl } from "../share/routes.js";
import { store } from "../store.js";
import type { Alert, Device } from "../types.js";
import { sendTemplate, sendText, whatsappEnabled } from "./client.js";

export const WA_PREFIX = "wa:";
export const isWhatsApp = (deviceId: string) => deviceId.startsWith(WA_PREFIX);

/** A little under WhatsApp's 24 hours, so a message doesn't miss the window in transit. */
const WINDOW_MS = 23.5 * 3_600_000;

/**
 * Watchlist alerts for a WhatsApp chat. Inside 24h of their last message we can write
 * freely; after that WhatsApp only allows an approved template (if one is configured).
 */
export async function sendAlerts(d: Device, alerts: Alert[], now = Date.now()): Promise<void> {
  if (!whatsappEnabled() || !alerts.length) return;
  const to = d.id.slice(WA_PREFIX.length);
  const top = alerts.slice(0, 3);
  for (const a of top) {
    const offer = await store.findOffer(a.offerId);
    if (offer) await store.putShare(offer); // so the link keeps working
  }
  const open = d.whatsapp && now - Date.parse(d.whatsapp.lastInboundAt) < WINDOW_MS;
  if (open) {
    const lines = top.map((a) => `*${a.title}*\n${a.body}\n${shareUrl(a.offerId)}`);
    const more = alerts.length > top.length ? `\n\n…and ${alerts.length - top.length} more.` : "";
    await sendText(to, `New on your watchlist:\n\n${lines.join("\n\n")}${more}\n\nReply STOP to end alerts.`);
  } else if (config.whatsapp.alertTemplate) {
    await sendTemplate(to, config.whatsapp.alertTemplate, [top[0].title, shareUrl(top[0].offerId)]);
  }
}
