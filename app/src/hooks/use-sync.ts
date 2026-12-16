import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { api } from '@/lib/api';
import { useApp } from '@/store/app';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

async function getPushToken(): Promise<string | null> {
  if (!Device.isDevice) return null;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('deals', {
        name: 'Deal alerts',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    let { granted } = await Notifications.getPermissionsAsync();
    if (!granted) granted = (await Notifications.requestPermissionsAsync()).granted;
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
  const { deviceId, location, radiusKm, interests, watchlist, onboarded } = useApp();
  const token = useRef<string | null>(null);

  useEffect(() => {
    if (!onboarded) return;
    void (async () => {
      token.current ??= await getPushToken();
      api.registerDevice(deviceId, { pushToken: token.current, location, radiusKm, interests }).catch(() => {});
    })();
  }, [deviceId, location, radiusKm, interests, onboarded]);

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
      content: { title: `Ends tomorrow: ${title}`, body: `Your saved deal at ${store} expires tomorrow.`, data: { offerId } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
    });
  } catch {
    return undefined;
  }
}

export const cancelReminder = (id?: string) => (id ? Notifications.cancelScheduledNotificationAsync(id).catch(() => {}) : undefined);
