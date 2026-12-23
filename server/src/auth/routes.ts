import { Hono } from "hono";
import { z } from "zod";
import { allowedLength, LIMITS as LIMITS_BASIC, unlimited } from "../billing/plan.js";
import { fail } from "../lib/http.js";
import { queueDeviceCheck } from "../jobs/queue.js";
import { seal, unseal } from "../social/secrets.js";
import { store } from "../store.js";
import {
  PrefsSchema,
  SavedSchema,
  SYNC_FIELDS,
  UsedSchema,
  WatchItemSchema,
  type SyncField,
  type User,
  type UserData,
} from "../types.js";
import { appleRefreshToken, revokeApple } from "./apple.js";
import { requireAuth, type AuthEnv } from "./middleware.js";
import { deleteSupabaseUser, supabaseEnabled } from "./supabase.js";

export const auth = new Hono<AuthEnv>();

const LIMITS = { watchlist: 50, saved: 500, used: 1000 } as const;

const DataSchema = z.object({
  watchlist: z.array(WatchItemSchema).max(LIMITS.watchlist),
  saved: z.array(SavedSchema).max(LIMITS.saved),
  used: z.array(UsedSchema).max(LIMITS.used),
  prefs: PrefsSchema.nullable(),
});

const dataOf = (u: User): UserData => ({
  watchlist: u.watchlist,
  saved: u.saved,
  used: u.used,
  prefs: u.prefs,
  changedAt: u.changedAt,
});

export const publicUser = (u: User) => ({
  id: u.id,
  /** The Supabase id: what RevenueCat knows this person as. */
  authId: u.authId,
  email: u.email,
  name: u.name,
  providers: u.providers,
  createdAt: u.createdAt,
  data: dataOf(u),
});

/** "My bank cards" is a Pro feature: a Basic account keeps the cards it already had. */
const basicPrefs = (u: User, prefs: NonNullable<UserData["prefs"]>) => (unlimited(u) ? prefs : { ...prefs, cards: u.prefs?.cards ?? [] });

/** Re-check watchlists on the user's phones after their watchlist changed. */
async function recheck(userId: string) {
  for (const d of await store.devicesForUser(userId)) await queueDeviceCheck(d.id);
}

auth.use("/v1/me/*", requireAuth);

auth.get("/v1/me", (c) => c.json(publicUser(c.get("user"))));

/** Sign in with Apple gives the app a one-time code. Kept as a token so deletion can revoke it. */
auth.post("/v1/me/apple", async (c) => {
  const body = z.object({ authorizationCode: z.string().min(1).max(2000) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw fail(400, "authorizationCode is required");
  const refresh = await appleRefreshToken(body.data.authorizationCode);
  if (refresh) await store.updateProfile(c.get("user").id, { appleRefresh: seal(refresh) });
  return c.json({ ok: true });
});

/**
 * Delete the account and everything synced with it, including the Supabase sign-in record.
 * Phones keep working signed out. (Required by the App Store for apps with sign-in.)
 */
auth.delete("/api/account", requireAuth, async (c) => {
  const u = c.get("user");
  // Best effort: a problem at Apple must not stop someone deleting their account.
  if (u.appleRefresh) await Promise.resolve().then(() => revokeApple(unseal(u.appleRefresh!))).catch((e) => console.warn("[apple]", (e as Error).message));
  // The sign-in record goes first: if that fails, nothing is lost and the shopper can try again.
  if (supabaseEnabled() && !u.authId.startsWith("dev:")) {
    try {
      await deleteSupabaseUser(u.authId);
    } catch (e) {
      console.error("[account] could not delete the Supabase user:", (e as Error).message);
      throw fail(502, "We couldn't delete your account just now. Please try again.");
    }
  }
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
  if (!body.success) throw fail(400, body.error.issues[0]?.message ?? "invalid data");
  const u = c.get("user");
  const local = body.data;
  const now = new Date().toISOString();
  const next: Partial<UserData> = {
    watchlist: union(u.watchlist, local.watchlist ?? [], key.watchlist, LIMITS.watchlist),
    saved: union(u.saved, local.saved ?? [], key.saved, LIMITS.saved).sort((a, b) => b.savedAt.localeCompare(a.savedAt)),
    used: union(u.used, local.used ?? [], key.used, LIMITS.used).sort((a, b) => b.at.localeCompare(a.at)),
    // The account's preferences win; a new account takes the phone's.
    prefs: u.prefs ?? (local.prefs ? basicPrefs(u, local.prefs) : null),
  };
  // Basic accounts keep what they had and add only up to the limit.
  next.watchlist = next.watchlist!.slice(0, allowedLength(u, u.watchlist.length, LIMITS_BASIC.watches));
  next.saved = next.saved!.slice(0, allowedLength(u, u.saved.length, LIMITS_BASIC.savedDeals));
  const changedAt = Object.fromEntries(SYNC_FIELDS.map((f) => [f, now]));
  const saved = await store.setUserData(u.id, { ...next, changedAt });
  if ((local.watchlist?.length ?? 0) > 0) await recheck(u.id);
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
  if (!body.success) throw fail(400, body.error.issues[0]?.message ?? "invalid data");
  const u = c.get("user");
  const { changedAt, ...fields } = body.data;
  const patch: Partial<UserData> = {};
  const accepted: Partial<Record<SyncField, string>> = {};
  const limited: SyncField[] = [];
  const skew = Date.now() + 5 * 60_000; // never let a phone's clock claim the future
  for (const f of SYNC_FIELDS) {
    const value = fields[f];
    const at = changedAt[f];
    if (value === undefined || !at) continue;
    const when = new Date(Math.min(Date.parse(at), skew)).toISOString();
    const server = u.changedAt[f];
    if (server && Date.parse(server) > Date.parse(when)) continue;
    const over =
      (f === "saved" && (value as UserData["saved"]).length > allowedLength(u, u.saved.length, LIMITS_BASIC.savedDeals)) ||
      (f === "watchlist" && (value as UserData["watchlist"]).length > allowedLength(u, u.watchlist.length, LIMITS_BASIC.watches));
    if (over) {
      limited.push(f);
      continue;
    }
    (patch as Record<string, unknown>)[f] = f === "prefs" && value ? basicPrefs(u, value as NonNullable<UserData["prefs"]>) : value;
    accepted[f] = when;
  }
  const saved = Object.keys(accepted).length ? await store.setUserData(u.id, { ...patch, changedAt: accepted }) : u;
  if (accepted.watchlist) await recheck(u.id);
  return c.json({ ...dataOf(saved!), accepted: Object.keys(accepted), limited });
});
