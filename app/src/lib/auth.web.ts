import { supabase } from './supabase';
import type { AuthProvider } from './types';

export { sendEmailCode, verifyEmailCode, signOut, deleteAccount } from './account';

/** The web preview has no native sign-in; only the email code works there. */
export class SignInCancelled extends Error {}

export const availableProviders = async (): Promise<AuthProvider[]> => (supabase ? ['email'] : []);

const unsupported = async (): Promise<never> => {
  throw new Error('Sign-in is available in the iOS and Android apps');
};
export const signInWithApple = unsupported;
export const signInWithGoogle = unsupported;
