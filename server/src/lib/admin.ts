import { timingSafeEqual } from "node:crypto";
import { createMiddleware } from "hono/factory";
import { config } from "../config.js";
import { fail } from "./http.js";

export function isAdmin(header: string | undefined) {
  if (!config.adminToken || !header?.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(config.adminToken);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const requireAdmin = createMiddleware(async (c, next) => {
  if (!isAdmin(c.req.header("authorization"))) throw fail(401, "unauthorized");
  await next();
});
