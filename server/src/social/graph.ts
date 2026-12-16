import { createHmac } from "node:crypto";
import { config } from "../config.js";

/**
 * Minimal Meta Graph API client (Instagram + Facebook share it).
 * Every call carries appsecret_proof when an app secret is configured, so a
 * leaked token is useless without the secret.
 */

export type GraphErrorKind = "auth" | "permission" | "not_found" | "rate_limit" | "transient" | "other";

export class GraphError extends Error {
  constructor(
    message: string,
    readonly kind: GraphErrorKind,
    readonly code: number | null,
    readonly subcode: number | null,
    readonly status: number,
  ) {
    super(message);
    this.name = "GraphError";
  }
}

/** Meta error codes -> what Pinch should do about them. */
export function classify(status: number, code: number | null, subcode: number | null): GraphErrorKind {
  if (code === 190 || code === 102 || code === 463 || code === 467) return "auth"; // expired / invalid token
  if (code === 4 || code === 17 || code === 32 || code === 613 || code === 80001 || code === 80002 || code === 80004) {
    return "rate_limit";
  }
  if (code === 10 || code === 200 || (code != null && code >= 200 && code < 300)) return "permission";
  if (code === 100 && subcode === 33) return "not_found"; // object does not exist / no permission to see it
  if (code === 110 || code === 803) return "not_found"; // unknown username / alias
  if (code === 100) return "not_found"; // Business Discovery: not a business account, or no such user
  if (code === 1 || code === 2 || status >= 500) return "transient";
  if (status === 429) return "rate_limit";
  return "other";
}

/** Highest usage percentage Meta reported in its throttling headers (0-100). */
export function usageFromHeaders(h: Headers): number {
  let max = 0;
  for (const name of ["x-app-usage", "x-business-use-case-usage", "x-ad-account-usage"]) {
    const raw = h.get(name);
    if (!raw) continue;
    try {
      const walk = (v: unknown): void => {
        if (typeof v === "number") max = Math.max(max, v);
        else if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === "object") {
          for (const [k, x] of Object.entries(v)) if (k !== "type" && k !== "estimated_time_to_regain_access") walk(x);
        }
      };
      walk(JSON.parse(raw));
    } catch {
      /* ignore malformed header */
    }
  }
  return max;
}

let throttledUntil = 0;
/** True while Meta says we're close to our limits; pollers should wait. */
export const isThrottled = () => Date.now() < throttledUntil;

export function appSecretProof(token: string) {
  return createHmac("sha256", config.meta.appSecret).update(token).digest("hex");
}

export type GraphFetch = typeof fetch;
let fetchImpl: GraphFetch = (...a) => fetch(...a);
/** Tests swap the network out. */
export const setGraphFetch = (f: GraphFetch) => {
  fetchImpl = f;
};

export async function graph<T>(
  path: string,
  params: Record<string, string | number | undefined>,
  token: string,
  init: { method?: "GET" | "POST" | "DELETE" } = {},
): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${config.meta.graphVersion}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
  // OAuth endpoints authenticate with client_secret instead of a token.
  if (token) {
    url.searchParams.set("access_token", token);
    if (config.meta.appSecret) url.searchParams.set("appsecret_proof", appSecretProof(token));
  }

  let res: Response;
  try {
    res = await fetchImpl(url, { method: init.method ?? "GET", signal: AbortSignal.timeout(20_000) });
  } catch (err) {
    throw new GraphError(`network: ${(err as Error).message}`, "transient", null, null, 0);
  }

  const usage = usageFromHeaders(res.headers);
  if (usage >= 90) throttledUntil = Date.now() + 30 * 60_000;
  else if (usage >= 75) throttledUntil = Date.now() + 5 * 60_000;

  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number; error_subcode?: number } };
  if (!res.ok || body.error) {
    const e = body.error ?? {};
    const kind = classify(res.status, e.code ?? null, e.error_subcode ?? null);
    if (kind === "rate_limit") throttledUntil = Date.now() + 60 * 60_000;
    throw new GraphError(e.message ?? `HTTP ${res.status}`, kind, e.code ?? null, e.error_subcode ?? null, res.status);
  }
  return body as T;
}
