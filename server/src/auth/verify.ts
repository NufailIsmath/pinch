import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";
import { config } from "../config.js";
import type { AuthProvider } from "../types.js";

/**
 * Checks the ID tokens that Sign in with Apple and Google Sign-In give the app.
 * The keys are the providers' published JWKS, cached by jose.
 */
const ISSUERS: Record<AuthProvider, string[]> = {
  apple: ["https://appleid.apple.com"],
  google: ["https://accounts.google.com", "accounts.google.com"],
};

let keys: Record<AuthProvider, JWTVerifyGetKey> = {
  apple: createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys")),
  google: createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs")),
};

/** Tests swap in local keys. */
export function setKeySource(provider: AuthProvider, source: JWTVerifyGetKey) {
  keys = { ...keys, [provider]: source };
}

export const audiences = (p: AuthProvider) => (p === "apple" ? config.auth.appleAudiences : config.auth.googleAudiences);
export const providerEnabled = (p: AuthProvider) => audiences(p).length > 0;

export class AuthError extends Error {}

export type Identity = { sub: string; email: string | null; emailVerified: boolean };

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/* Nonces: issued by the server, signed, good for 10 minutes. The app passes sha256(nonce)
   to Apple, so the token carries it, and sends the nonce here; a stolen token can't be replayed
   with a fresh one. */

const secret = config.auth.secret || randomBytes(32).toString("hex");
const NONCE_TTL = 10 * 60_000;

export function issueNonce(now = Date.now()) {
  const body = `${(now + NONCE_TTL).toString(36)}.${randomBytes(16).toString("base64url")}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

function checkNonce(nonce: string, now = Date.now()) {
  const i = nonce.lastIndexOf(".");
  if (i < 0) return false;
  const body = nonce.slice(0, i);
  const mac = Buffer.from(nonce.slice(i + 1));
  const want = Buffer.from(createHmac("sha256", secret).update(body).digest("base64url"));
  if (mac.length !== want.length || !timingSafeEqual(mac, want)) return false;
  return parseInt(body.split(".")[0], 36) > now;
}

export async function verifyIdToken(provider: AuthProvider, idToken: string, nonce?: string | null): Promise<Identity> {
  const aud = audiences(provider);
  if (!aud.length) throw new AuthError(`${provider} sign-in is not set up on this server`);
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(idToken, keys[provider], { issuer: ISSUERS[provider], audience: aud, clockTolerance: 30 }));
  } catch (e) {
    throw new AuthError(`invalid ${provider} token: ${(e as Error).message}`);
  }
  if (!payload.sub) throw new AuthError("token has no subject");

  if (provider === "apple") {
    // Apple tokens must carry the nonce we issued, hashed.
    if (!nonce || !checkNonce(nonce)) throw new AuthError("sign-in expired, try again");
    if (payload.nonce !== sha256(nonce)) throw new AuthError("nonce mismatch");
  } else if (nonce || payload.nonce) {
    // Google only carries one when the app asked for it; then it must match.
    if (!nonce || !checkNonce(nonce) || (payload.nonce !== nonce && payload.nonce !== sha256(nonce))) throw new AuthError("nonce mismatch");
  }

  const email = typeof payload.email === "string" ? payload.email.toLowerCase() : null;
  // Apple sends "true"/"false" strings, Google booleans.
  const emailVerified = payload.email_verified === true || payload.email_verified === "true";
  return { sub: payload.sub, email, emailVerified };
}

/* Sessions: an opaque random token for the app; only its hash is stored. */

export const newSessionToken = () => `pinch_${randomBytes(32).toString("base64url")}`;
export const hashToken = (token: string) => sha256(token);
