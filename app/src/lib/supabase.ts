import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';

/**
 * Supabase Auth. Nobody is signed in until they choose to be: browsing never
 * creates a session (not even an anonymous one).
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** The session is bigger than one Keychain entry should hold, so it's stored in pieces. */
const CHUNK = 1800;
const keychain = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
const secureStorage = {
  async getItem(key: string) {
    const count = Number(await SecureStore.getItemAsync(key));
    if (!count) return null;
    const parts = await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)));
    return parts.every((p) => p !== null) ? parts.join('') : null;
  },
  async setItem(key: string, value: string) {
    const count = Math.ceil(value.length / CHUNK);
    for (let i = 0; i < count; i++) await SecureStore.setItemAsync(`${key}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK), keychain);
    await SecureStore.setItemAsync(key, String(count), keychain);
  },
  async removeItem(key: string) {
    const count = Number(await SecureStore.getItemAsync(key));
    await SecureStore.deleteItemAsync(key);
    for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${key}.${i}`);
  },
};

/** Null until the project's URL and anon key are built into the app. */
export const supabase =
  // Not while the web preview is pre-rendered, where there is no storage.
  url && anonKey && typeof window !== 'undefined'
    ? createClient(url, anonKey, {
        auth: {
          storage: Platform.OS === 'web' ? AsyncStorage : secureStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      })
    : null;

// Refresh tokens only while the app is in front.
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}
