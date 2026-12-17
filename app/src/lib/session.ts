import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** The session token: Keychain / Keystore on phones, local storage on web. Cached in memory. */
const KEY = 'pinch.session';
let token: string | null = null;
let loaded = false;

export async function loadToken() {
  if (loaded) return token;
  try {
    token = Platform.OS === 'web' ? await AsyncStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
  } catch {
    token = null;
  }
  loaded = true;
  return token;
}

export const currentToken = () => token;

export async function saveToken(next: string | null) {
  token = next;
  loaded = true;
  if (Platform.OS === 'web') {
    if (next) await AsyncStorage.setItem(KEY, next);
    else await AsyncStorage.removeItem(KEY);
    return;
  }
  if (next) await SecureStore.setItemAsync(KEY, next, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
  else await SecureStore.deleteItemAsync(KEY);
}
