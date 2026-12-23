import { Hono, type Context } from "hono";
import { z } from "zod";
import { config } from "../config.js";
import { seal, unseal } from "../social/secrets.js";
import { appleRefreshToken, revokeApple } from "./apple.js";
import { checkDevice } from "../jobs/hunter.js";
import { store } from "../store.js";
import {
  PrefsSchema,
  SavedSchema,
  SYNC_FIELDS,
  UsedSchema,
  WatchItemSchema,
  type AuthProvider,
  type SyncField,
  type User,
  type UserData,
} from "../types.js";
import { AuthError, hashToken, issueNonce, newSessionToken, providerEnabled, verifyIdToken } from "./verify.js";

export const auth = new Hono();

const LIMITS = { watchlist: 50, saved: 500, used: 1000 } as const;

const DataSchema = z.object({
  watchlist: z.array(WatchItemSchema).max(LIMITS.watchlist),
  saved: z.array(SavedSchema).max(LIMITS.saved),
  used: z.array(UsedSchema).max(LIMITS.used),
  prefs: PrefsSchema.nullable(),
});

const bearer = (c: Context) => {
  const h = c.req.header("authorization");
  return h?.startsWith("Bearer ") ? h.slice(7).trim() : null;
};

/** The signed-in user for this request, if any. */
export async function currentUser(c: Context): Promise<User | undefined> {
  const token = bearer(c);
  return token ? store.sessionUser(hashToken(token)) : undefined;
}

const dataOf = (u: User): UserData => ({
  watchlist: u.watchlist,
  saved: u.saved,
  used: u.used,
  prefs: u.prefs,
  changedAt: u.changedAt,
});

export const publicUser = (u: User) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  providers: [u.appleSub && "apple", u.googleSub && "google"].filter(Boolean) as AuthProvider[],
  createdAt: u.createdAt,
  data: dataOf(u),
});

/** Re-check watchlists on the user's phones after their watchlist changed. */
async function recheck(userId: string) {
  for (const d of await store.devicesForUser(userId)) void checkDevice(d).catch(() => {});
}

/* ---------- Sign in ---------- */

auth.get("/v1/auth/config", (c) =>
  c.json({ apple: providerEnabled("apple"), google: providerEnabled("google"), storage: store.kind }),
);

/** A one-time value the app hands to Apple (hashed) and back to us with the token. */
auth.get("/v1/auth/nonce", (c) => c.json({ nonce: issueNonce() }));

const SignInBody = z.object({
  idToken: z.string().min(20).max(8000),
  nonce: z.string().max(200).nullable().optional(),
  /** Apple only shares the name on the very first sign-in, with the app, not in the token. */
  name: z.string().trim().max(120).nullable().optional(),
  /** Apple's one-time code, used to get a token that account deletion can revoke. */
  authorizationCode: z.string().max(2000).nullable().optional(),
});

auth.post("/v1/auth/:provider{apple|google}", async (c) => {
  const provider = c.req.param("provider") as AuthProvider;
  const body = SignInBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "idToken is required" }, 400);
  if (!providerEnabled(provider)) return c.json({ error: `${provider} sign-in is not set up on this server` }, 503);

  let id;
  try {
    id = await verifyIdToken(provider, body.data.idToken, body.data.nonce);
  } catch (e) {
    if (e instanceof AuthError) return c.json({ error: e.message }, 401);
    throw e;
  }

  const subKey = provider === "apple" ? "appleSub" : "googleSub";
  const email = id.emailVerified ? id.email : null;
  const name = body.data.name || null;
  let user = await store.findUser(provider, id.sub);
  const signedIn = await currentUser(c);
  let isNew = false;

  if (!user && signedIn && !signedIn[subKey]) {
    // Already signed in with the other provider: link this one to the same account.
    user = await store.updateProfile(signedIn.id, { [subKey]: id.sub, email, name });
  } else if (user) {
    user = await store.updateProfile(user.id, { email, name });
  } else {
    user = await store.createUser({ provider, sub: id.sub, email, name });
    isNew = true;
  }
  if (!user) return c.json({ error: "could not sign in" }, 500);

  if (provider === "apple" && body.data.authorizationCode) {
    const refresh = await appleRefreshToken(body.data.authorizationCode);
    if (refresh) user = (await store.updateProfile(user.id, { appleRefresh: seal(refresh) })) ?? user;
  }

  const token = newSessionToken();
  await store.createSession(hashToken(token), user.id, new Date(Date.now() + config.auth.sessionDays * 86_400_000));
  return c.json({ token, user: publicUser(user), isNew });
});

auth.post("/v1/auth/signout", async (c) => {
  const token = bearer(c);
  if (token) await store.deleteSession(hashToken(token));
  return c.json({ ok: true });
});

/* ---------- The signed-in user ---------- */

auth.use("/v1/me", requireUser);
auth.use("/v1/me/*", requireUser);

async function requireUser(c: Context, next: () => Promise<void>) {
  const user = await currentUser(c);
  if (!user) return c.json({ error: "sign in required" }, 401);
  c.set("user" as never, user as never);
  await next();
}
const userOf = (c: Context) => c.get("user" as never) as User;

auth.get("/v1/me", (c) => c.json(publicUser(userOf(c))));

/**
 * Delete the account and everything synced with it. Phones keep working signed out.
 * (Required by the App Store for apps with sign-in.)
 */
auth.delete("/v1/me", async (c) => {
  const u = userOf(c);
  // Best effort: a problem at Apple must not stop someone deleting their account.
  if (u.appleRefresh) await Promise.resolve().then(() => revokeApple(unseal(u.appleRefresh!))).catch((e) => console.warn("[apple]", (e as Error).message));
  await store.deleteUser(u.id);
  return c.json({ ok: true });
});

const key = {
  watchlist: (w: UserData["watchlist"][number]) => `${w.kind}|${w.label.trim().toLowerCase()}`,
  saved: (s: UserData["saved"][number]) => s.offer.id,
  used: (u: UserData["used"][number]) => u.offerId,
};

function union<T>(a: T[], b: T[], k: (v: T) => string, limit: number) {
  const seen = new Set<string>();
  return [...a, ...b].filter((v) => !seen.has(k(v)) && seen.add(k(v))).slice(0, limit);
}

/**
 * First sign-in on a phone: combine what the phone had with what the account has,
 * so nothing saved before signing in is lost.
 */
auth.post("/v1/me/merge", async (c) => {
  const body = DataSchema.partial().safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? "invalid data" }, 400);
  const u = userOf(c);
  const local = body.data;
  const now = new Date().toISOString();
  const next: Partial<UserData> = {
    watchlist: union(u.watchlist, local.watchlist ?? [], key.watchlist, LIMITS.watchlist),
    saved: union(u.saved, local.saved ?? [], key.saved, LIMITS.saved).sort((a, b) => b.savedAt.localeCompare(a.savedAt)),
    used: union(u.used, local.used ?? [], key.used, LIMITS.used).sort((a, b) => b.at.localeCompare(a.at)),
    // The account's preferences win; a new account takes the phone's.
    prefs: u.prefs ?? local.prefs ?? null,
  };
  const changedAt = Object.fromEntries(SYNC_FIELDS.map((f) => [f, now]));
  const saved = await store.setUserData(u.id, { ...next, changedAt });
  if ((local.watchlist?.length ?? 0) > 0) void recheck(u.id);
  return c.json(dataOf(saved!));
});

const PushBody = DataSchema.partial().extend({
  /** When the phone last changed each field it sends. */
  changedAt: z.partialRecord(z.enum(SYNC_FIELDS), z.iso.datetime({ offset: true })),
});

/**
 * Push local changes. Each field is last-writer-wins: it's applied only if the
 * phone changed it after the account last did. Returns the account's data, which
 * the phone adopts for any field where the account is newer.
 */
auth.put("/v1/me/data", async (c) => {
  const body = PushBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? "invalid data" }, 400);
  const u = userOf(c);
  const { changedAt, ...fields } = body.data;
  const patch: Partial<UserData> = {};
  const accepted: Partial<Record<SyncField, string>> = {};
  const skew = Date.now() + 5 * 60_000; // never let a phone's clock claim the future
  for (const f of SYNC_FIELDS) {
    const value = fields[f];
    const at = changedAt[f];
    if (value === undefined || !at) continue;
    const when = new Date(Math.min(Date.parse(at), skew)).toISOString();
    const server = u.changedAt[f];
    if (server && Date.parse(server) > Date.parse(when)) continue;
    (patch as Record<string, unknown>)[f] = value;
    accepted[f] = when;
  }
  const saved = Object.keys(accepted).length ? await store.setUserData(u.id, { ...patch, changedAt: accepted }) : u;
  if (accepted.watchlist) void recheck(u.id);
  return c.json({ ...dataOf(saved!), accepted: Object.keys(accepted) });
});
