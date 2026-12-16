import { readFileSync, existsSync } from "node:fs";

// Minimal .env loader so the server runs with zero extra tooling.
if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);

export const config = {
  port: num(process.env.PORT, 8787),
  /** When no AI key is configured the server serves realistic demo offers. */
  aiEnabled: Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
  model: process.env.AI_MODEL ?? "claude-opus-5-5",
  /** How long a discovered set of offers for an area/category stays fresh. */
  cacheTtlMinutes: num(process.env.CACHE_TTL_MINUTES, 180),
  /** Cron expression for the background deal hunter. */
  scanCron: process.env.SCAN_CRON ?? "17 */3 * * *",
  dataDir: process.env.DATA_DIR ?? "./data",
  maxSearchesPerDiscovery: num(process.env.MAX_SEARCHES_PER_DISCOVERY, 6),
  /** How often due social accounts are checked (each account still waits SOCIAL_POLL_MINUTES). */
  socialCron: process.env.SOCIAL_CRON ?? "*/20 * * * *",
  /** Public URL of this server (used for OAuth redirects and the business page). */
  publicUrl: (process.env.PUBLIC_URL ?? `http://localhost:${num(process.env.PORT, 8787)}`).replace(/\/$/, ""),
  /** Bearer token for admin endpoints (following social accounts by hand). */
  adminToken: process.env.ADMIN_TOKEN ?? "",
  meta: {
    appId: process.env.META_APP_ID ?? "",
    appSecret: process.env.META_APP_SECRET ?? "",
    graphVersion: process.env.META_GRAPH_VERSION ?? "v24.0",
    /** Pinch's own Instagram professional account + its token, for Business Discovery. */
    igUserId: process.env.META_IG_USER_ID ?? "",
    igAccessToken: process.env.META_IG_ACCESS_TOKEN ?? "",
    /** Set once the app is approved for Page Public Content Access. */
    ppca: process.env.META_PPCA === "true",
    webhookVerifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN ?? "",
    /** Minutes between polls of one social account. */
    pollMinutes: num(process.env.SOCIAL_POLL_MINUTES, 60),
    /** Ignore posts older than this. */
    maxPostAgeDays: num(process.env.SOCIAL_MAX_POST_AGE_DAYS, 21),
  },
};

export const socialEnabled = {
  /** Merchants can connect their Pages / Instagram accounts. */
  connect: Boolean(config.meta.appId && config.meta.appSecret),
  /** Public Instagram business accounts can be read by username. */
  discovery: Boolean(config.meta.igUserId && config.meta.igAccessToken),
};
