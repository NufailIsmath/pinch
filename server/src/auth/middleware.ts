import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { config } from "../config.js";
import { fail } from "../lib/http.js";
import { store } from "../store.js";
import type { User } from "../types.js";
import { verifyAccessToken, type Claims } from "./supabase.js";

export type AuthEnv = { Variables: { user: User } };
export type OptionalAuthEnv = { Variables: { user?: User } };

/** Laptop testing without Supabase: `X-Dev-User-Id: anything` signs in. Never in production. */
function devClaims(c: Context): Claims | null {
  if (process.env.NODE_ENV !== "development" || config.supabase.jwtSecret || config.supabase.url) return null;
  const id = c.req.header("x-dev-user-id")?.trim();
  return id && /^[A-Za-z0-9_.-]{1,64}$/.test(id) ? { sub: `dev:${id}`, email: null, name: id, providers: ["email"] } : null;
}

/** The account behind this request, created on its first use. */
async function userFor(c: Context): Promise<User | undefined> {
  const header = c.req.header("authorization");
  const claims = header?.startsWith("Bearer ") ? await verifyAccessToken(header.slice(7).trim()) : devClaims(c);
  if (!claims || (await store.isDeleted(claims.sub))) return undefined;
  const found = await store.findByAuthId(claims.sub);
  if (!found) return store.createUser({ authId: claims.sub, providers: claims.providers, email: claims.email, name: claims.name });
  const stale = (claims.email && !found.email) || (claims.name && !found.name) || claims.providers.some((p) => !found.providers.includes(p));
  return stale ? ((await store.updateProfile(found.id, { email: claims.email, name: claims.name, providers: claims.providers })) ?? found) : found;
}

/** Public routes: knows who is asking when they are signed in. */
export const optionalAuth = createMiddleware<OptionalAuthEnv>(async (c, next) => {
  const user = await userFor(c);
  if (user) c.set("user", user);
  await next();
});

export const requireAuth = createMiddleware<AuthEnv>(async (c, next) => {
  const user = await userFor(c);
  if (!user) throw fail(401, "sign in required");
  c.set("user", user);
  await next();
});
