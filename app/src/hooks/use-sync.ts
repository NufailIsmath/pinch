import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { api, ApiError } from '@/lib/api';
import { refreshPlan } from '@/lib/plan';
import { endSession, sessionState } from '@/lib/session';
import { keysOf } from '@/lib/sync-merge';
import type { AccountData, SyncField } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { useApp } from '@/store/app';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

/** Asks for notification permission only when `ask` is true: someone is watching for deals. */
async function getPushToken(ask: boolean): Promise<string | null> {
  if (!Device.isDevice) return null;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('deals', {
        name: tr('Deal alerts'),
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    let { granted } = await Notifications.getPermissionsAsync();
    if (!granted && ask) granted = (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return null; // run `eas init` to enable remote push
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch {
    return null;
  }
}

/** Keeps the server in sync with this device: push token, location, preferences, watchlist. */
export function useServerSync() {
  const { deviceId, location, radiusKm, interests, watchlist, onboarded, lang } = useApp();
  const accountId = useApp((s) => s.account?.id);
  const token = useRef<string | null>(null);
  const watching = watchlist.length > 0;
  const sessionReady = useSessionReady();
  useAccountSync(sessionReady);

  // What the plan allows, at launch, on coming back and after signing in or out.
  useEffect(() => {
    if (!sessionReady) return;
    void refreshPlan();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void refreshPlan();
    });
    return () => sub.remove();
  }, [sessionReady, accountId]);

  useEffect(() => {
    if (!onboarded || !sessionReady) return;
    void (async () => {
      token.current ??= await getPushToken(watching);
      api.registerDevice(deviceId, { pushToken: token.current, location, radiusKm, interests, lang }).catch(() => {});
    })();
    // accountId: re-register on sign-in / sign-out so the server links the phone to the account.
  }, [deviceId, location, radiusKm, interests, lang, onboarded, sessionReady, accountId, watching]);

  useEffect(() => {
    if (!onboarded) return;
    api.setWatchlist(deviceId, watchlist).catch(() => {});
  }, [deviceId, watchlist, onboarded]);

  // Open the offer when a deal alert is tapped.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      const offerId = res.notification.request.content.data?.offerId;
      if (typeof offerId === 'string') router.push({ pathname: '/offer/[id]', params: { id: offerId } });
    });
    return () => sub.remove();
  }, []);
}

/** The stored session is read once at launch, before anything syncs. */
function useSessionReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void sessionState().then((state) => {
      // Signed in on a previous install whose keychain entry is gone (or the reverse).
      const s = useApp.getState();
      if (state === 'out' && s.account) s.setAccount(null);
      if (state === 'in' && !s.account) void endSession();
      setReady(true);
    });
  }, []);
  return ready;
}

const toWire = (s: ReturnType<typeof useApp.getState>, f: SyncField): Partial<Omit<AccountData, 'changedAt'>> => {
  switch (f) {
    case 'watchlist':
      return { watchlist: s.watchlist };
    case 'saved':
      return { saved: Object.values(s.saved).map(({ offer, savedAt }) => ({ offer, savedAt })) };
    case 'used':
      return { used: s.used };
    case 'prefs':
      return { prefs: { radiusKm: s.radiusKm, interests: s.interests, expiryReminders: s.expiryReminders, cards: s.cards } };
  }
};

/** The session ended on the server (signed out elsewhere, or account deleted). */
async function dropSession(e: unknown) {
  // A 401 because no token could be fetched says nothing about the session.
  if (e instanceof ApiError && e.status === 401 && (await sessionState()) !== 'unknown') {
    await endSession();
    useApp.getState().setAccount(null);
  }
}

async function pull() {
  if (!useApp.getState().account) return;
  try {
    const { data, ...account } = await api.me();
    useApp.getState().setAccount(account);
    useApp.getState().applyRemote(data);
  } catch (e) {
    await dropSession(e);
  }
}

let pushing = false;
async function push() {
  const s = useApp.getState();
  if (!s.account || !s.dirty.length || pushing) return;
  pushing = true;
  const fields = s.dirty.filter((f) => s.changedAt[f]);
  const changedAt = Object.fromEntries(fields.map((f) => [f, s.changedAt[f]]));
  const body: Partial<Omit<AccountData, 'changedAt'>> = Object.assign({}, ...fields.map((f) => toWire(s, f)));
  const keys = {
    ...(body.watchlist ? { watchlist: keysOf('watchlist', body.watchlist) } : {}),
    ...(body.saved ? { saved: keysOf('saved', body.saved) } : {}),
    ...(body.used ? { used: keysOf('used', body.used) } : {}),
  };
  try {
    const res = await api.push({ ...body, changedAt });
    useApp.getState().markPushed({ changedAt, keys }, res.accepted);
    // Anything another phone changed more recently comes back here.
    useApp.getState().applyRemote(res);
    if (res.limited.length) useApp.getState().dropDirty(res.limited);
  } catch (e) {
    await dropSession(e);
  } finally {
    pushing = false;
  }
}

/** Saved deals, watchlist, used deals and preferences follow the account across phones. */
function useAccountSync(ready: boolean) {
  const accountId = useApp((s) => s.account?.id);
  const dirty = useApp((s) => s.dirty);

  // Pull at launch and whenever the app comes back to the foreground.
  useEffect(() => {
    if (!ready || !accountId) return;
    void pull().then(push);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void pull().then(push);
    });
    return () => sub.remove();
  }, [ready, accountId]);

  // Push local edits shortly after they happen (batched).
  useEffect(() => {
    if (!ready || !accountId || !dirty.length) return;
    const t = setTimeout(() => void push(), 1500);
    return () => clearTimeout(t);
  }, [ready, accountId, dirty]);
}

/** Local reminder the morning before a saved deal expires. */
export async function scheduleExpiryReminder(title: string, store: string, validUntil: string | null, offerId: string) {
  if (!validUntil) return undefined;
  const when = new Date(`${validUntil}T09:00:00`);
  when.setDate(when.getDate() - 1);
  if (when.getTime() < Date.now() + 60_000) return undefined;
  try {
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted && !(await Notifications.requestPermissionsAsync()).granted) return undefined;
    return await Notifications.scheduleNotificationAsync({
      content: { title: tr('Ends tomorrow: {title}', { title }), body: tr('Your saved deal at {store} expires tomorrow.', { store }), data: { offerId } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
    });
  } catch {
    return undefined;
  }
}

export const cancelReminder = (id?: string) => (id ? Notifications.cancelScheduledNotificationAsync(id).catch(() => {}) : undefined);
