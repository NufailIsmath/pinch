import { timingSafeEqual } from "node:crypto";
import { config } from "../config.js";

export function isAdmin(header: string | undefined) {
  if (!config.adminToken || !header?.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(config.adminToken);
  return a.length === b.length && timingSafeEqual(a, b);
}
