import { supabase } from './supabase';

/** The signed-in shopper's access token (refreshed when it has expired), or null. */
export async function accessToken(): Promise<string | null> {
  if (!supabase) return null;
  try {
    return (await supabase.auth.getSession()).data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/**
 * "unknown" is a session that can't be refreshed right now (usually offline).
 * It is still stored, so it must not be treated as signed out.
 */
export async function sessionState(): Promise<'in' | 'out' | 'unknown'> {
  if (!supabase) return 'out';
  try {
    const { data, error } = await supabase.auth.getSession();
    return data.session ? 'in' : error ? 'unknown' : 'out';
  } catch {
    return 'unknown';
  }
}

export async function endSession() {
  await supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
}
