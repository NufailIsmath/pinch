import { tr } from '@/lib/i18n';
import { router } from 'expo-router';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Card } from '@/components/glass';
import { Icon } from '@/components/icon';
import { OfferRow } from '@/components/offer-card';
import { Tap } from '@/components/pressable';
import { Screen } from '@/components/screen';
import { Segmented } from '@/components/segmented';
import { EmptyState } from '@/components/states';
import { Text } from '@/components/text';
import { daysLeft, localCurrency, money } from '@/lib/format';
import type { WatchItem } from '@/lib/types';
import { useApp } from '@/store/app';
import { categoryMeta, useTheme } from '@/theme';

const KIND_ICON: Record<WatchItem['kind'], { sf: SFSymbol; md: AndroidSymbol }> = {
  store: { sf: 'storefront', md: 'storefront' },
  brand: { sf: 'tag', md: 'sell' },
  product: { sf: 'bag', md: 'shopping_bag' },
  category: { sf: 'square.grid.2x2', md: 'category' },
};

function WatchRow({ item, last }: { item: WatchItem; last: boolean }) {
  const t = useTheme();
  const remove = useApp((s) => s.removeWatch);
  const icon = item.category ? categoryMeta[item.category] : KIND_ICON[item.kind];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 14, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: t.hairline }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.fill, alignItems: 'center', justifyContent: 'center' }}>
        <Icon ios={icon.sf} android={icon.md} size={18} color={t.text} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="headline">{item.label}</Text>
        <Text variant="caption" tone="tertiary" style={{ textTransform: 'capitalize' }}>{tr(item.kind)}</Text>
      </View>
      <Tap onPress={() => remove(item.id)} accessibilityLabel={tr('Stop watching {name}', { name: item.label })} hitSlop={10}>
        <Icon ios="minus.circle" android="remove_circle_outline" size={22} color={t.textTertiary} />
      </Tap>
    </View>
  );
}

export default function Saved() {
  const t = useTheme();
  const [tab, setTab] = useState<'deals' | 'watch'>('deals');
  const saved = useApp((s) => s.saved);
  const watchlist = useApp((s) => s.watchlist);
  const used = useApp((s) => s.used);

  const deals = useMemo(() => Object.values(saved).map((s) => s.offer).sort((a, b) => (daysLeft(a) ?? 99) - (daysLeft(b) ?? 99)), [saved]);
  const location = useApp((s) => s.location);
  // Never add rupees to pounds: total per currency, lead with the local one.
  const totals = useMemo(() => {
    const local = location?.currency ?? localCurrency();
    const by = new Map<string, number>();
    for (const u of used) if (u.saved > 0) by.set(u.currencyCode ?? local, (by.get(u.currencyCode ?? local) ?? 0) + u.saved);
    return [...by.entries()].sort(([a, x], [b, y]) => (a === local ? -1 : b === local ? 1 : y - x));
  }, [used, location?.currency]);
  const [lead, ...others] = totals;
  const signedIn = useApp((s) => !!s.account);
  const hasData = deals.length > 0 || watchlist.length > 0;

  return (
    <Screen>
      <View style={{ paddingHorizontal: 20 }}>
        <Text variant="hero">{tr('Saved')}</Text>
      </View>

      {used.length > 0 ? (
        <View style={{ paddingHorizontal: 20 }}>
          <Card style={{ padding: 18, gap: 2 }}>
            <Text variant="overline" tone="tertiary">{tr('Saved with Pinch')}</Text>
            <Text variant="hero" tone="accent">{lead ? money(lead[1], lead[0]) : used.length}</Text>
            <Text variant="caption" tone="secondary">
              {lead ? tr(used.length === 1 ? 'across {n} deal' : 'across {n} deals', { n: used.length }) : tr(used.length === 1 ? 'deal used' : 'deals used')}
              {others.length ? `  ·  ${tr('plus {amounts} abroad', { amounts: others.map(([c, v]) => money(v, c)).join(', ') })}` : ''}
            </Text>
          </Card>
        </View>
      ) : null}

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'deals', label: `${tr('Deals')}${deals.length ? ` · ${deals.length}` : ''}` },
          { value: 'watch', label: `${tr('Watching')}${watchlist.length ? ` · ${watchlist.length}` : ''}` },
        ]}
      />

      {tab === 'deals' ? (
        deals.length ? (
          <View style={{ paddingHorizontal: 20 }}>
            {deals.map((o, i) => (
              <View key={o.id} style={{ opacity: (daysLeft(o) ?? 0) < 0 ? 0.4 : 1 }}>
                <OfferRow offer={o} divider={i < deals.length - 1} />
              </View>
            ))}
          </View>
        ) : (
          <EmptyState icon={{ sf: 'heart', md: 'favorite_border' }} title={tr('No saved deals')} body={tr("Tap the heart on a deal to keep it here. You'll get a reminder the day before it ends.")} />
        )
      ) : (
        <View style={{ paddingHorizontal: 20 }}>
          <Tap onPress={() => router.push('/watch-add')} scaleTo={0.98}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderBottomWidth: watchlist.length ? 0.5 : 0, borderBottomColor: t.hairline }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center' }}>
                <Icon ios="plus" android="add" size={18} color={t.canvas} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="headline">{tr('Watch a store, brand or product')}</Text>
                <Text variant="caption" tone="tertiary">{tr('Get notified when a new deal appears')}</Text>
              </View>
            </View>
          </Tap>
          {watchlist.map((w, i) => <WatchRow key={w.id} item={w} last={i === watchlist.length - 1} />)}
        </View>
      )}

      {!signedIn && hasData ? (
        <Tap onPress={() => router.push('/settings')} scaleTo={0.98} style={{ marginHorizontal: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderTopWidth: 0.5, borderTopColor: t.hairline }}>
            <Icon ios="icloud" android="cloud" size={18} color={t.textSecondary} />
            <Text variant="caption" tone="secondary" style={{ flex: 1 }}>{tr('Sign in to keep these on all your phones')}</Text>
            <Icon ios="chevron.right" android="chevron_right" size={14} color={t.textTertiary} />
          </View>
        </Tap>
      ) : null}
    </Screen>
  );
}
