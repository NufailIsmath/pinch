import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Glass } from '@/components/glass';
import { Tap } from '@/components/pressable';
import { Screen } from '@/components/screen';
import { EmptyState } from '@/components/states';
import { Text } from '@/components/text';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import type { Alert } from '@/lib/types';
import { useApp } from '@/store/app';
import { radius, useTheme } from '@/theme';

export default function Alerts() {
  const t = useTheme();
  const deviceId = useApp((s) => s.deviceId);
  const watchCount = useApp((s) => s.watchlist.length);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.alerts(deviceId);
      setAlerts(list);
      if (list.some((a) => !a.read)) void api.markAlertsRead(deviceId).catch(() => {});
    } catch {
      // keep what we have
    } finally {
      setLoading(false);
    }
  }, [deviceId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <Screen refreshing={loading} onRefresh={load}>
      <View style={{ paddingHorizontal: 20 }}>
        <Text variant="hero">Alerts</Text>
        <Text tone="secondary">New deals Pinch found for your watchlist</Text>
      </View>
      {alerts.length === 0 ? (
        <EmptyState
          emoji="🔔"
          title={watchCount ? 'All quiet for now' : 'Nothing to watch yet'}
          body={
            watchCount
              ? 'Pinch is scanning the web and social media for your watchlist. New deals land here and on your lock screen.'
              : 'Add stores, brands or products to your watchlist and Pinch will alert you when they go on offer.'
          }
          action={watchCount ? undefined : 'Add to watchlist'}
          onAction={watchCount ? undefined : () => router.push('/watch-add')}
        />
      ) : (
        <View style={{ paddingHorizontal: 20, gap: 10 }}>
          {alerts.map((a) => (
            <Tap key={a.id} scaleTo={0.98} onPress={() => router.push({ pathname: '/offer/[id]', params: { id: a.offerId } })}>
              <Glass radius={radius.lg} style={{ padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: a.read ? 'transparent' : t.accent }} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="headline">{a.title}</Text>
                  <Text tone="secondary" numberOfLines={2}>{a.body}</Text>
                </View>
                <Text variant="caption" tone="tertiary">{timeAgo(a.createdAt)}</Text>
              </Glass>
            </Tap>
          ))}
        </View>
      )}
    </Screen>
  );
}
