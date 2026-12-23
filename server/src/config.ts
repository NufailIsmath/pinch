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

function aiProvider(): "anthropic" | "gemini" | null {
  const hasClaude = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  const hasGemini = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  const wanted = process.env.AI_PROVIDER?.toLowerCase();
  if (wanted === "gemini") return hasGemini ? "gemini" : null;
  if (wanted === "anthropic" || wanted === "claude") return hasClaude ? "anthropic" : null;
  return hasClaude ? "anthropic" : hasGemini ? "gemini" : null;
}

export const config = {
  port: num(process.env.PORT, 8787),
  /** "anthropic" or "gemini". Defaults to whichever has a key (Claude when both do). */
  aiProvider: aiProvider(),
  /** When no AI key is configured the server serves realistic demo offers. */
  aiEnabled: aiProvider() !== null,
  /** Made-up sample deals, for development only: production shows real deals or none. */
  demoData: aiProvider() === null && (process.env.NODE_ENV !== "production" || process.env.ALLOW_DEMO_DATA === "true"),
  model: process.env.AI_MODEL ?? "claude-opus-5-5",
  gemini: {
    apiKey: process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? "",
    /** "-latest" alias follows Google's current Flash model, which has a free tier. */
    model: process.env.GEMINI_MODEL ?? "gemini-flash-latest",
    /** Stay under the free tier's requests-per-minute limit. */
    rpm: num(process.env.GEMINI_RPM, 8),
  },
  /** How long a discovered set of offers for an area/category stays fresh. */
  cacheTtlMinutes: num(process.env.CACHE_TTL_MINUTES, 180),
  /** Cron expression for the background deal hunter. */
  scanCron: process.env.SCAN_CRON ?? "17 */3 * * *",
  dataDir: process.env.DATA_DIR ?? "./data",
  /** Postgres (with PostGIS) connection string. Without it, data lives in DATA_DIR/store.json. */
  databaseUrl: process.env.DATABASE_URL ?? "",
  /** Supabase Auth: who people are. The service role key is only used to delete accounts. */
  supabase: {
    url: (process.env.SUPABASE_URL ?? "").replace(/\/$/, ""),
    jwtSecret: process.env.SUPABASE_JWT_SECRET ?? "",
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  },
  /** Pinch Pro purchases. Basic limits apply only when the webhook secret is set. */
  revenuecat: {
    webhookSecret: process.env.REVENUECAT_WEBHOOK_SECRET ?? "",
    entitlement: process.env.REVENUECAT_ENTITLEMENT ?? "pro",
  },
  auth: {
    /** The app's bundle id, for revoking Sign in with Apple when an account is deleted. */
    appleBundleId: (process.env.APPLE_BUNDLE_IDS ?? "io.codinglegends.pinch").split(",")[0]!.trim(),
    /** Optional: lets account deletion revoke Sign in with Apple. The key is the .p8 file's text. */
    appleTeamId: process.env.APPLE_TEAM_ID ?? "",
    appleKeyId: process.env.APPLE_KEY_ID ?? "",
    applePrivateKey: (process.env.APPLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"),
  },
  maxSearchesPerDiscovery: num(process.env.MAX_SEARCHES_PER_DISCOVERY, 6),
  /** How often due social accounts are checked (each account still waits SOCIAL_POLL_MINUTES). */
  socialCron: process.env.SOCIAL_CRON ?? "*/20 * * * *",
  /** Public URL of this server (used for OAuth redirects and the business page). */
  publicUrl: (process.env.PUBLIC_URL ?? `http://localhost:${num(process.env.PORT, 8787)}`).replace(/\/$/, ""),
  /** Shown on the privacy, terms and support pages. */
  supportEmail: process.env.SUPPORT_EMAIL ?? "",
  /** Bearer token for admin endpoints (following social accounts by hand). */
  adminToken: process.env.ADMIN_TOKEN ?? "",
  /** Pinch on WhatsApp (Meta's Cloud API). */
  whatsapp: {
    token: process.env.WHATSAPP_TOKEN ?? "",
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN ?? "",
    appSecret: process.env.WHATSAPP_APP_SECRET || process.env.META_APP_SECRET || "",
    /** Approved template for alerts after the 24h window: body {{1}} = deal, {{2}} = link. */
    alertTemplate: process.env.WHATSAPP_ALERT_TEMPLATE ?? "",
    templateLanguage: process.env.WHATSAPP_TEMPLATE_LANG ?? "en",
  },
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
