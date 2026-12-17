import { createHmac } from "node:crypto";
import type { Context } from "hono";
import { getConnInfo } from "@hono/node-server/conninfo";
import { config } from "../config.js";

/**
 * The caller's network, for counting signed-out "still on?" answers once per network
 * and for rate limits. Stored only as a keyed hash.
 *
 * Behind a load balancer or proxy set TRUST_PROXY=true, and the last address in
 * X-Forwarded-For (the one your proxy added) is used. Otherwise it's the socket address,
 * because anyone can write their own X-Forwarded-For.
 */
export function clientIp(c: Context): string | null {
  if (process.env.TRUST_PROXY === "true") {
    const hops = (c.req.header("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (hops.length) return hops.at(-1)!;
  }
  try {
    return getConnInfo(c).remote.address ?? null;
  } catch {
    return null; // not running on a Node socket (tests)
  }
}

/** IPv6 phones get a whole /64, so that's one network; IPv4 is used as is. */
export function networkOf(ip: string): string {
  const v4 = ip.match(/^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i);
  if (v4) return v4[1];
  const [head] = ip.toLowerCase().split("%");
  const parts = head.split("::");
  const left = parts[0] ? parts[0].split(":") : [];
  const right = parts[1] ? parts[1].split(":") : [];
  const groups = parts.length > 1 ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

const key = () => process.env.TOKEN_SECRET || config.meta.appSecret || "pinch-local";

export function netHash(c: Context): string | null {
  const ip = clientIp(c);
  return ip ? createHmac("sha256", key()).update(networkOf(ip)).digest("base64url").slice(0, 22) : null;
}

/** Fixed-window counter per key, in memory (per server process). */
export function rateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, { n: number; until: number }>();
  return (k: string, now = Date.now()): boolean => {
    const h = hits.get(k);
    if (!h || h.until <= now) {
      if (hits.size > 50_000) for (const [x, v] of hits) if (v.until <= now) hits.delete(x);
      hits.set(k, { n: 1, until: now + windowMs });
      return true;
    }
    return ++h.n <= limit;
  };
}
