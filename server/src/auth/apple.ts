import { importPKCS8, SignJWT } from "jose";
import { config } from "../config.js";

/**
 * Apple asks apps to revoke "Sign in with Apple" when someone deletes their account.
 * That needs a key from the developer account (APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY).
 * Without it, accounts are still deleted; only the revocation is skipped.
 */
export const appleRevocationEnabled = () => Boolean(config.auth.appleTeamId && config.auth.appleKeyId && config.auth.applePrivateKey);

const clientId = () => config.auth.appleAudiences[0]!;

async function clientSecret() {
  const key = await importPKCS8(config.auth.applePrivateKey, "ES256");
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: config.auth.appleKeyId })
    .setIssuer(config.auth.appleTeamId)
    .setSubject(clientId())
    .setAudience("https://appleid.apple.com")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
}

async function call(path: "token" | "revoke", params: Record<string, string>) {
  return fetch(`https://appleid.apple.com/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId(), client_secret: await clientSecret(), ...params }),
    signal: AbortSignal.timeout(10_000),
  });
}

/** Swap the one-time code from the app for a refresh token we can revoke later. */
export async function appleRefreshToken(code: string): Promise<string | null> {
  if (!appleRevocationEnabled()) return null;
  try {
    const res = await call("token", { grant_type: "authorization_code", code });
    if (!res.ok) return null;
    return ((await res.json()) as { refresh_token?: string }).refresh_token ?? null;
  } catch (e) {
    console.warn("[apple] code exchange failed", (e as Error).message);
    return null;
  }
}

export async function revokeApple(refreshToken: string): Promise<void> {
  if (!appleRevocationEnabled()) return;
  const res = await call("revoke", { token: refreshToken, token_type_hint: "refresh_token" });
  if (!res.ok) console.warn(`[apple] revoke failed (${res.status})`);
}
