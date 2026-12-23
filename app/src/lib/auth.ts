import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { api } from './api';
import { saveToken } from './session';
import type { Account, AccountData, AuthProvider } from './types';
import { useApp } from '@/store/app';

/**
 * Sign in with Apple (iOS) and Google (iOS + Android). Both hand the app an ID token
 * that the server checks; the server then gives back its own session token.
 */

const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

type GoogleModule = typeof import('@react-native-google-signin/google-signin');
let google: GoogleModule | null | undefined;

/** The native Google module isn't in Expo Go; load it only when there. */
function googleSdk(): GoogleModule | null {
  if (google !== undefined) return google;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    google = require('@react-native-google-signin/google-signin') as GoogleModule;
    google.GoogleSignin.configure({ webClientId: googleWebClientId, iosClientId: googleIosClientId });
  } catch {
    google = null;
  }
  return google;
}

export class SignInCancelled extends Error {}

export async function availableProviders(): Promise<AuthProvider[]> {
  const server = await api.authConfig().catch(() => ({ apple: false, google: false }));
  const out: AuthProvider[] = [];
  if (server.apple && Platform.OS === 'ios' && (await AppleAuthentication.isAvailableAsync().catch(() => false))) out.push('apple');
  if (server.google && (Platform.OS === 'ios' ? googleIosClientId : googleWebClientId) && googleSdk()) out.push('google');
  return out;
}

export async function signInWithApple() {
  const { nonce } = await api.nonce();
  // Apple puts what we pass into the token; the server checks it against sha256(nonce).
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  let cred: AppleAuthentication.AppleAuthenticationCredential;
  try {
    cred = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new SignInCancelled();
    throw e;
  }
  if (!cred.identityToken) throw new Error('Apple did not return a token');
  // Apple shares the name only the first time, so pass it along.
  const name = cred.fullName ? AppleAuthentication.formatFullName(cred.fullName).trim() || null : null;
  return finish(await api.signIn('apple', { idToken: cred.identityToken, nonce, name, authorizationCode: cred.authorizationCode }));
}

export async function signInWithGoogle() {
  const sdk = googleSdk();
  if (!sdk) throw new Error('Google sign-in needs a development build');
  const { GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes } = sdk;
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res)) throw new SignInCancelled();
    if (!res.data.idToken) throw new Error('Google did not return a token');
    return finish(await api.signIn('google', { idToken: res.data.idToken, name: res.data.user.name }));
  } catch (e) {
    if (isErrorWithCode(e) && e.code === statusCodes.SIGN_IN_CANCELLED) throw new SignInCancelled();
    throw e;
  }
}

/** Store the session, then combine this phone's data with the account's. */
async function finish(res: { token: string; user: Account & { data: AccountData } }) {
  await saveToken(res.token);
  const { data: _data, ...account } = res.user;
  const s = useApp.getState();
  s.setAccount(account);
  const merged = await api.merge({
    watchlist: s.watchlist,
    saved: Object.values(s.saved).map(({ offer, savedAt }) => ({ offer, savedAt })),
    used: s.used,
    prefs: { radiusKm: s.radiusKm, interests: s.interests, expiryReminders: s.expiryReminders, cards: s.cards },
  });
  useApp.getState().applyRemote(merged, { force: true });
  return account;
}

/** Sign out on this phone. What's on the phone stays; the account keeps its copy. */
export async function signOut() {
  await api.signOut().catch(() => {});
  await saveToken(null);
  if (useApp.getState().account?.providers.includes('google')) await googleSdk()?.GoogleSignin.signOut().catch(() => {});
  useApp.getState().setAccount(null);
}

export async function deleteAccount() {
  await api.deleteAccount();
  await signOut();
}
