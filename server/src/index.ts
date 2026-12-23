import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { config } from "./config.js";
import { pages } from "./pages.js";
import { startHunter } from "./jobs/hunter.js";
import { business } from "./business/routes.js";
import { billing } from "./billing/routes.js";
import { startWorker } from "./jobs/worker.js";
import { auth } from "./auth/routes.js";
import { api } from "./routes.js";
import { store } from "./store.js";
import { social } from "./social/routes.js";
import { share } from "./share/routes.js";
import { whatsapp } from "./whatsapp/routes.js";

const app = new Hono();
// Request lines include query strings (a shopper's coordinates), so production turns this off.
if (process.env.LOG_REQUESTS !== "false") app.use("*", logger());
app.use("*", cors());
app.onError((err, c) => {
  if (err instanceof HTTPException) return err.getResponse();
  console.error(err);
  return c.json({ error: "something went wrong" }, 500);
});
app.route("/", api);
app.route("/", auth);
app.route("/", billing);
app.route("/", social);
app.route("/", share);
app.route("/", business);
app.route("/", whatsapp);
app.route("/", pages);

await store.init();
if (!config.aiEnabled && !config.demoData) console.warn("[offers] no AI key: web discovery is off, so only shops' connected posts will show. Set GEMINI_API_KEY or ANTHROPIC_API_KEY.");
console.log(`[db] ${store.kind === "postgres" ? "Postgres" : `local file in ${config.dataDir}`}`);

const server = serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, (info) => {
  console.log(`Pinch API on http://localhost:${info.port} (${config.aiEnabled ? `live discovery via ${config.aiProvider === "gemini" ? `Gemini (${config.gemini.model})` : `Claude (${config.model})`}` : config.demoData ? "demo mode — set GEMINI_API_KEY or ANTHROPIC_API_KEY for live discovery" : "no AI key"})`);
});
// With several copies of the server, exactly one should run the scheduled jobs.
if (process.env.RUN_JOBS !== "false") {
  startHunter();
  startWorker();
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.once(sig, () => {
    server.close();
    void store.close().finally(() => process.exit(0));
  });
}
