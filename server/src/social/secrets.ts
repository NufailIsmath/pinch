import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";

/**
 * Page tokens are stored encrypted (AES-256-GCM). The key comes from
 * TOKEN_SECRET, or is derived from the Meta app secret when that isn't set.
 */
function key(): Buffer {
  const secret = process.env.TOKEN_SECRET || config.meta.appSecret;
  if (!secret) throw new Error("TOKEN_SECRET or META_APP_SECRET is required to store social tokens");
  return Buffer.from(hkdfSync("sha256", secret, "pinch", "social-token", 32));
}

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), enc.toString("base64url")].join(".");
}

export function unseal(sealed: string): string {
  const [v, iv, tag, enc] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !enc) throw new Error("bad sealed token");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64url")), d.final()]).toString("utf8");
}

const hmac = (data: string) => createHmac("sha256", config.meta.appSecret).update(data).digest();

/** OAuth `state`: signed timestamp + nonce, so the callback needs no session storage. */
export function signState(): string {
  const payload = `${Date.now()}.${randomBytes(9).toString("base64url")}`;
  return `${payload}.${hmac(payload).toString("base64url")}`;
}

export function verifyState(state: string, maxAgeMs = 15 * 60_000): boolean {
  const i = state.lastIndexOf(".");
  if (i < 0) return false;
  const payload = state.slice(0, i);
  const sig = Buffer.from(state.slice(i + 1), "base64url");
  const want = hmac(payload);
  if (sig.length !== want.length || !timingSafeEqual(sig, want)) return false;
  const ts = Number(payload.split(".")[0]);
  return Number.isFinite(ts) && Date.now() - ts < maxAgeMs;
}

/** Webhook payloads are signed with the app secret: `X-Hub-Signature-256: sha256=<hex>`. */
export function verifyWebhookSignature(rawBody: string, header: string | undefined): boolean {
  if (!header?.startsWith("sha256=") || !config.meta.appSecret) return false;
  const got = Buffer.from(header.slice(7), "hex");
  const want = createHmac("sha256", config.meta.appSecret).update(rawBody, "utf8").digest();
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Facebook `signed_request` (deauthorize + data deletion callbacks). */
export function parseSignedRequest(signed: string): { user_id?: string } | null {
  const [sig, payload] = signed.split(".");
  if (!sig || !payload) return null;
  const got = Buffer.from(sig, "base64url");
  const want = createHmac("sha256", config.meta.appSecret).update(payload).digest();
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return data?.algorithm?.toUpperCase() === "HMAC-SHA256" ? data : null;
  } catch {
    return null;
  }
}
