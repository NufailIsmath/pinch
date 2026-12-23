import { tr } from '@/lib/i18n';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { OfferRow } from '@/components/offer-card';
import { Screen } from '@/components/screen';
import { Segmented } from '@/components/segmented';
import { EmptyState, Skeleton } from '@/components/states';
import { Text } from '@/components/text';
import { useFeed } from '@/hooks/use-feed';
import { useLocation } from '@/hooks/use-location';
import { daysLeft } from '@/lib/format';
import { CATEGORIES } from '@/lib/types';
import { useApp } from '@/store/app';

type Sort = 'closest' | 'savings' | 'ending';
const ALL = CATEGORIES.filter((c) => c !== 'other');

export default function Nearby() {
  const { location, locate } = useLocation();
  const radiusKm = useApp((s) => s.radiusKm);
  const [sort, setSort] = useState<Sort>('closest');
  const { offers, loading, error, reload } = useFeed(location, ALL, radiusKm);

  const sorted = useMemo(() => {
    const list = [...offers];
    if (sort === 'closest') list.sort((a, b) => (a.distanceKm ?? 99) - (b.distanceKm ?? 99));
    if (sort === 'savings') list.sort((a, b) => (b.discountPercent ?? 0) - (a.discountPercent ?? 0));
    if (sort === 'ending') list.sort((a, b) => (daysLeft(a) ?? 99) - (daysLeft(b) ?? 99));
    return list;
  }, [offers, sort]);

  return (
    <Screen refreshing={loading && offers.length > 0} onRefresh={reload}>
      <View style={{ paddingHorizontal: 20, gap: 2 }}>
        <Text variant="hero">{tr('Nearby')}</Text>
        <Text tone="secondary">{offers.length ? tr('{n} deals within {km} km', { n: offers.length, km: radiusKm }) : tr('Deals within {km} km', { km: radiusKm })}{location?.city ? ` · ${location.city}` : ''}</Text>
      </View>
      <Segmented<Sort>
        value={sort}
        onChange={setSort}
        options={[
          { value: 'closest', label: tr('Closest') },
          { value: 'savings', label: tr('Best value') },
          { value: 'ending', label: tr('Ending soon') },
        ]}
      />
      {!location ? (
        <EmptyState icon={{ sf: 'location', md: 'location_on' }} title={tr('Location needed')} body={tr('Pinch needs your location to find deals around you.')} action={tr('Enable location')} onAction={locate} />
      ) : loading && !offers.length ? (
        <View style={{ paddingHorizontal: 20, gap: 14 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} />)}</View>
      ) : error && !offers.length ? (
        <EmptyState icon={{ sf: 'wifi.slash', md: 'wifi_off' }} title={tr("Can't reach Pinch")} body={error} action={tr('Try again')} onAction={reload} />
      ) : (
        <View style={{ paddingHorizontal: 20 }}>
          {sorted.map((o, i) => <OfferRow key={o.id} offer={o} divider={i < sorted.length - 1} />)}
        </View>
      )}
    </Screen>
  );
}
