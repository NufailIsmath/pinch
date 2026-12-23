import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { finishSignIn, signOut as endAccount } from './account';
import { api } from './api';
import { supabase } from './supabase';
import type { AuthProvider } from './types';
import { useApp } from '@/store/app';

export { sendEmailCode, verifyEmailCode } from './account';

/**
 * Sign in with Apple (iOS), Google (iOS + Android) or a code by email. Apple and
 * Google hand the app an ID token, which Supabase checks and turns into a session.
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
  if (!supabase) return [];
  const out: AuthProvider[] = [];
  if (Platform.OS === 'ios' && (await AppleAuthentication.isAvailableAsync().catch(() => false))) out.push('apple');
  if ((Platform.OS === 'ios' ? googleIosClientId : googleWebClientId) && googleSdk()) out.push('google');
  out.push('email');
  return out;
}

export async function signInWithApple() {
  if (!supabase) throw new Error('Sign-in isn’t set up in this build');
  const nonce = Crypto.randomUUID();
  // Apple puts the hash into its token; Supabase checks it against the raw value.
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
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: cred.identityToken, nonce });
  if (error) throw error;
  // Apple shares the name only the first time, so keep it now.
  const name = cred.fullName ? AppleAuthentication.formatFullName(cred.fullName).trim() : '';
  if (name) {
    await supabase.auth.updateUser({ data: { full_name: name } }).catch(() => {});
    await supabase.auth.refreshSession().catch(() => {});
  }
  const account = await finishSignIn();
  // Lets "Delete account" also revoke Sign in with Apple.
  if (cred.authorizationCode) await api.appleCode(cred.authorizationCode).catch(() => {});
  return account;
}

export async function signInWithGoogle() {
  const sdk = googleSdk();
  if (!sdk || !supabase) throw new Error('Google sign-in needs a development build');
  const { GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes } = sdk;
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res)) throw new SignInCancelled();
    if (!res.data.idToken) throw new Error('Google did not return a token');
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: res.data.idToken });
    if (error) throw error;
    return finishSignIn();
  } catch (e) {
    if (isErrorWithCode(e) && e.code === statusCodes.SIGN_IN_CANCELLED) throw new SignInCancelled();
    throw e;
  }
}

async function leaveGoogle() {
  if (useApp.getState().account?.providers.includes('google')) await googleSdk()?.GoogleSignin.signOut().catch(() => {});
}

export async function signOut() {
  await leaveGoogle();
  await endAccount();
}

export async function deleteAccount() {
  await api.deleteAccount();
  await signOut();
}
