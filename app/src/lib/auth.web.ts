import { api } from './api';
import { saveToken } from './session';
import type { AuthProvider } from './types';
import { useApp } from '@/store/app';

/** The web preview has no native sign-in; the account section explains that. */
export class SignInCancelled extends Error {}

export const availableProviders = async (): Promise<AuthProvider[]> => [];

const unsupported = async (): Promise<never> => {
  throw new Error('Sign-in is available in the iOS and Android apps');
};
export const signInWithApple = unsupported;
export const signInWithGoogle = unsupported;

export async function signOut() {
  await api.signOut().catch(() => {});
  await saveToken(null);
  useApp.getState().setAccount(null);
}

export async function deleteAccount() {
  await api.deleteAccount();
  await signOut();
}
