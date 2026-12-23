import { createClient } from "@supabase/supabase-js";
import { createRemoteJWKSet, decodeProtectedHeader, errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";
import { config } from "../config.js";
import { fail } from "../lib/http.js";
import type { AuthProvider } from "../types.js";

/**
 * Supabase Auth signs people in; the server only checks the token it issued, locally.
 * Older projects sign with a shared secret (HS256). Newer ones use a key pair, whose
 * public half is fetched once and cached.
 */
let jwks: JWTVerifyGetKey | null = null;

export const supabaseEnabled = () => Boolean(config.supabase.url || config.supabase.jwtSecret);

export type Claims = { sub: string; email: string | null; name: string | null; providers: AuthProvider[] };

export async function verifyAccessToken(token: string): Promise<Claims | null> {
  if (!supabaseEnabled()) return null;
  const options = {
    audience: "authenticated",
    clockTolerance: 30,
    ...(config.supabase.url ? { issuer: `${config.supabase.url}/auth/v1` } : {}),
  };
  let payload: JWTPayload;
  let alg: string | undefined;
  try {
    alg = decodeProtectedHeader(token).alg;
  } catch {
    return null;
  }
  try {
    if (alg === "HS256") {
      if (!config.supabase.jwtSecret) return null;
      ({ payload } = await jwtVerify(token, new TextEncoder().encode(config.supabase.jwtSecret), { ...options, algorithms: ["HS256"] }));
    } else {
      if (!config.supabase.url) return null;
      jwks ??= createRemoteJWKSet(new URL(`${config.supabase.url}/auth/v1/.well-known/jwks.json`));
      ({ payload } = await jwtVerify(token, jwks, { ...options, algorithms: ["ES256", "RS256"] }));
    }
  } catch (e) {
    // Saying "signed out" here would sign real people out, so say "try again".
    const unreachable = !(e instanceof errors.JOSEError) || e.code === "ERR_JWKS_TIMEOUT" || e.code === "ERR_JOSE_GENERIC";
    if (unreachable) throw fail(503, "Sign-in can't be checked just now. Please try again.");
    return null;
  }
  // Anonymous Supabase sessions are not accounts.
  if (!payload.sub || payload.is_anonymous === true) return null;
  const meta = (payload.user_metadata ?? {}) as { full_name?: unknown; name?: unknown };
  const app = (payload.app_metadata ?? {}) as { providers?: unknown };
  const name = [meta.full_name, meta.name].find((v): v is string => typeof v === "string" && v.trim().length > 0);
  const providers = (Array.isArray(app.providers) ? app.providers : []).filter((p): p is AuthProvider => p === "apple" || p === "google" || p === "email");
  return { sub: payload.sub, email: typeof payload.email === "string" && payload.email ? payload.email.toLowerCase() : null, name: name?.slice(0, 120) ?? null, providers };
}

/** Remove the sign-in record at Supabase. Needs the service role key, which never leaves the server. */
export async function deleteSupabaseUser(authId: string): Promise<void> {
  if (!config.supabase.url || !config.supabase.serviceRoleKey) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required to delete accounts");
  const supabase = createClient(config.supabase.url, config.supabase.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await supabase.auth.admin.deleteUser(authId);
  // Already gone is what we wanted.
  if (error && error.status !== 404) throw error;
}
