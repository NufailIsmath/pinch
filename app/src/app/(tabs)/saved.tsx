import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Glass } from '@/components/glass';
import { Icon } from '@/components/icon';
import { OfferRow } from '@/components/offer-card';
import { Tap } from '@/components/pressable';
import { Screen } from '@/components/screen';
import { Segmented } from '@/components/segmented';
import { EmptyState } from '@/components/states';
import { Text } from '@/components/text';
import { daysLeft } from '@/lib/format';
import type { WatchItem } from '@/lib/types';
import { useApp } from '@/store/app';
import { categoryMeta, radius, useTheme } from '@/theme';

const KIND_ICON: Record<WatchItem['kind'], { ios: 'storefront.fill' | 'tag.fill' | 'cart.fill' | 'square.grid.2x2.fill'; android: 'storefront' | 'sell' | 'shopping_cart' | 'category' }> = {
  store: { ios: 'storefront.fill', android: 'storefront' },
  brand: { ios: 'tag.fill', android: 'sell' },
  product: { ios: 'cart.fill', android: 'shopping_cart' },
  category: { ios: 'square.grid.2x2.fill', android: 'category' },
};

function WatchRow({ item }: { item: WatchItem }) {
  const t = useTheme();
  const remove = useApp((s) => s.removeWatch);
  const icon = KIND_ICON[item.kind];
  return (
    <Glass radius={radius.lg} style={{ flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.accent2, alignItems: 'center', justifyContent: 'center' }}>
        {item.category ? <Text style={{ fontSize: 20 }}>{categoryMeta[item.category].emoji}</Text> : <Icon ios={icon.ios} android={icon.android} size={18} color="#fff" />}
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="headline">{item.label}</Text>
        <Text variant="caption" tone="secondary">Watching {item.kind} · auto-checked every few hours</Text>
      </View>
      <Tap onPress={() => remove(item.id)} accessibilityLabel={`Stop watching ${item.label}`} hitSlop={10}>
        <Icon ios="xmark.circle.fill" android="cancel" size={24} color={t.textTertiary} />
      </Tap>
    </Glass>
  );
}

export default function Saved() {
  const t = useTheme();
  const [tab, setTab] = useState<'deals' | 'watch'>('deals');
  const saved = useApp((s) => s.saved);
  const watchlist = useApp((s) => s.watchlist);
  const used = useApp((s) => s.used);

  const deals = useMemo(
    () => Object.values(saved).map((s) => s.offer).sort((a, b) => (daysLeft(a) ?? 99) - (daysLeft(b) ?? 99)),
    [saved],
  );
  const totalSaved = used.reduce((sum, u) => sum + u.saved, 0);

  return (
    <Screen>
      <View style={{ paddingHorizontal: 20 }}>
        <Text variant="hero">Saved</Text>
        <Text tone="secondary">Your deals and the things Pinch watches for you</Text>
      </View>

      {used.length > 0 ? (
        <View style={{ paddingHorizontal: 20 }}>
          <Glass radius={radius.xl} tint={t.savings} style={{ padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Text style={{ fontSize: 34 }}>💰</Text>
            <View>
              <Text variant="title" tone="inverse">{totalSaved > 0 ? `$${totalSaved.toFixed(2)} saved` : `${used.length} deals used`}</Text>
              <Text variant="caption" tone="inverse" style={{ opacity: 0.85 }}>across {used.length} deal{used.length === 1 ? '' : 's'} with Pinch</Text>
            </View>
          </Glass>
        </View>
      ) : null}

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'deals', label: `Deals${deals.length ? ` (${deals.length})` : ''}` },
          { value: 'watch', label: `Watchlist${watchlist.length ? ` (${watchlist.length})` : ''}` },
        ]}
      />

      {tab === 'deals' ? (
        deals.length ? (
          <View style={{ paddingHorizontal: 20, gap: 10 }}>
            {deals.map((o) => (
              <View key={o.id} style={{ opacity: (daysLeft(o) ?? 0) < 0 ? 0.45 : 1 }}>
                <OfferRow offer={o} />
              </View>
            ))}
          </View>
        ) : (
          <EmptyState emoji="💖" title="No saved deals yet" body="Tap the heart on any deal to keep it here. Pinch reminds you the day before it expires." />
        )
      ) : (
        <View style={{ gap: 10 }}>
          <View style={{ paddingHorizontal: 20 }}>
            <Tap onPress={() => router.push('/watch-add')} scaleTo={0.98}>
              <Glass radius={radius.lg} interactive style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Icon ios="plus.circle.fill" android="add_circle" size={26} color={t.accent} />
                <View style={{ flex: 1 }}>
                  <Text variant="headline">Watch a store, brand or product</Text>
                  <Text variant="caption" tone="secondary">Pinch hunts automatically and pings you when a deal drops</Text>
                </View>
              </Glass>
            </Tap>
          </View>
          <View style={{ paddingHorizontal: 20, gap: 10 }}>
            {watchlist.map((w) => <WatchRow key={w.id} item={w} />)}
          </View>
        </View>
      )}
    </Screen>
  );
}
