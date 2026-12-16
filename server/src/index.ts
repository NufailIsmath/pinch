import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { config } from "./config.js";
import { startHunter } from "./jobs/hunter.js";
import { api } from "./routes.js";
import { social } from "./social/routes.js";

const app = new Hono();
app.use("*", logger());
app.use("*", cors());
app.route("/", api);
app.route("/", social);

serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, (info) => {
  console.log(`Pinch API on http://localhost:${info.port} (${config.aiEnabled ? "live discovery" : "demo mode — set ANTHROPIC_API_KEY for live discovery"})`);
});
startHunter();
