import { createHmac } from "node:crypto";
import { config } from "../config.js";

/** How a shop's name is matched: spacing and capitals don't matter. */
export const storeKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * The key in a shop's private dashboard link. Derived from ADMIN_TOKEN, so nothing
 * extra is stored; changing ADMIN_TOKEN cancels every link.
 */
export function storeAccessKey(store: string): string | null {
  return config.adminToken ? createHmac("sha256", config.adminToken).update(`store:${storeKey(store)}`).digest("base64url").slice(0, 32) : null;
}

export const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
