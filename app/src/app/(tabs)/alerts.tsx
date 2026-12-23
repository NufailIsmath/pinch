import { tr } from '@/lib/i18n';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Tap } from '@/components/pressable';
import { Screen } from '@/components/screen';
import { EmptyState } from '@/components/states';
import { Text } from '@/components/text';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import type { Alert } from '@/lib/types';
import { useApp } from '@/store/app';
import { useTheme } from '@/theme';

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

  useFocusEffect(useCallback(() => void load(), [load]));

  return (
    <Screen refreshing={loading} onRefresh={load}>
      <View style={{ paddingHorizontal: 20 }}>
        <Text variant="hero">{tr('Alerts')}</Text>
      </View>
      {alerts.length === 0 ? (
        <EmptyState
          icon={{ sf: 'bell', md: 'notifications_none' }}
          title={tr(watchCount ? 'Nothing new yet' : 'No alerts yet')}
          body={tr(watchCount ? 'Pinch is checking your watchlist. New deals will show up here and on your lock screen.' : 'Watch a store, brand or product and Pinch will tell you when it goes on offer.')}
          action={watchCount ? undefined : tr('Add to watchlist')}
          onAction={watchCount ? undefined : () => router.push('/watch-add')}
        />
      ) : (
        <View style={{ paddingHorizontal: 20 }}>
          {alerts.map((a, i) => (
            <Tap key={a.id} scaleTo={0.98} onPress={() => router.push({ pathname: '/offer/[id]', params: { id: a.offerId } })}>
              <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 14, borderBottomWidth: i < alerts.length - 1 ? 0.5 : 0, borderBottomColor: t.hairline }}>
                <View style={{ width: 8, paddingTop: 7 }}>
                  {!a.read ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.accent }} /> : null}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row' }}>
                    <Text variant="headline" style={{ flex: 1 }} numberOfLines={1}>{a.title}</Text>
                    <Text variant="caption" tone="tertiary">{timeAgo(a.createdAt)}</Text>
                  </View>
                  <Text tone="secondary" numberOfLines={2}>{a.body}</Text>
                </View>
              </View>
            </Tap>
          ))}
        </View>
      )}
    </Screen>
  );
}
