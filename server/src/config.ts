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
};
