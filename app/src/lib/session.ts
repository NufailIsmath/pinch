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

export async function endSession() {
  await supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
}
