import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";

/** Thin client for Meta's WhatsApp Cloud API. */

export const whatsappEnabled = () => Boolean(config.whatsapp.token && config.whatsapp.phoneNumberId && config.whatsapp.appSecret);

async function send(to: string, message: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await fetch(`https://graph.facebook.com/${config.meta.graphVersion}/${config.whatsapp.phoneNumberId}/messages`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.whatsapp.token}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, ...message }),
      signal: AbortSignal.timeout(15_000),
    });
    // Never log the recipient: it's their phone number.
    if (!res.ok) console.warn(`[whatsapp] send failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
    return res.ok;
  } catch (err) {
    console.warn("[whatsapp] send failed", (err as Error).message);
    return false;
  }
}

/** A plain message. The first link in it gets a preview card. Only allowed within 24h of their last message. */
export const sendText = (to: string, body: string) => send(to, { type: "text", text: { body: body.slice(0, 4000), preview_url: true } });

/** A message with WhatsApp's own "Send location" button. */
export const askLocation = (to: string, body: string) =>
  send(to, { type: "interactive", interactive: { type: "location_request_message", body: { text: body }, action: { name: "send_location" } } });

/** A pre-approved template: the only way to message someone after the 24h window. */
export const sendTemplate = (to: string, name: string, params: string[]) =>
  send(to, {
    type: "template",
    template: {
      name,
      language: { code: config.whatsapp.templateLanguage },
      // Template variables can't contain line breaks.
      components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text: text.replace(/\s+/g, " ").slice(0, 200) })) }],
    },
  });

/** Webhooks are signed with the app secret: `X-Hub-Signature-256: sha256=<hex>`. */
export function validSignature(rawBody: string, header: string | undefined): boolean {
  if (!header?.startsWith("sha256=") || !config.whatsapp.appSecret) return false;
  const got = Buffer.from(header.slice(7), "hex");
  const want = createHmac("sha256", config.whatsapp.appSecret).update(rawBody, "utf8").digest();
  return got.length === want.length && timingSafeEqual(got, want);
}
