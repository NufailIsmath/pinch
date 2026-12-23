import { api } from './api';
import { endSession } from './session';
import { supabase } from './supabase';
import { useApp } from '@/store/app';

/** The parts of signing in and out that are the same on every platform. */

function client() {
  if (!supabase) throw new Error('Sign-in isn’t set up in this build');
  return supabase;
}

/** After Supabase signs someone in: combine this phone's data with their account's. */
export async function finishSignIn() {
  const { data: _data, ...account } = await api.me();
  const s = useApp.getState();
  s.setAccount(account);
  const merged = await api.merge({
    watchlist: s.watchlist,
    saved: Object.values(s.saved).map(({ offer, savedAt }) => ({ offer, savedAt })),
    used: s.used,
    prefs: { radiusKm: s.radiusKm, interests: s.interests, expiryReminders: s.expiryReminders, cards: s.cards },
  });
  useApp.getState().applyRemote(merged, { force: true });
  keepOnPhone(s.saved, s.watchlist);
  return account;
}

/**
 * On the Basic plan the account takes only so many saved deals and watches. Signing
 * in must not delete the rest from the phone, so they stay here, unsynced.
 */
function keepOnPhone(saved: ReturnType<typeof useApp.getState>['saved'], watchlist: ReturnType<typeof useApp.getState>['watchlist']) {
  const now = useApp.getState();
  const label = (w: (typeof watchlist)[number]) => `${w.kind}|${w.label.trim().toLowerCase()}`;
  const have = new Set(now.watchlist.map(label));
  useApp.setState({
    saved: { ...saved, ...now.saved },
    watchlist: [...now.watchlist, ...watchlist.filter((w) => !have.has(label(w)))],
  });
}

export async function sendEmailCode(email: string) {
  const { error } = await client().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
  if (error) throw error;
}

export async function verifyEmailCode(email: string, code: string) {
  const { error } = await client().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
  if (error) throw error;
  return finishSignIn();
}

/** Sign out on this phone. What's on the phone stays; the account keeps its copy. */
export async function signOut() {
  await endSession();
  useApp.getState().setAccount(null);
}

export async function deleteAccount() {
  await api.deleteAccount();
  await signOut();
}
