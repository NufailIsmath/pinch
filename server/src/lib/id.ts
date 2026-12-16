import { createHash, randomUUID } from "node:crypto";

/** Stable id so the same deal found twice is recognised as one. */
export function offerId(storeName: string, title: string, sourceUrl: string) {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return createHash("sha1").update(`${norm(storeName)}|${norm(title)}|${sourceUrl}`).digest("hex").slice(0, 16);
}

export const newId = () => randomUUID();
