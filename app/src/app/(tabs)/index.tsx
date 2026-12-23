import { tr } from '@/lib/i18n';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { AssistantBar } from '@/components/assistant-bar';
import { CategoryChips } from '@/components/chips';
import { Icon } from '@/components/icon';
import { OfferHeroCard, OfferRow } from '@/components/offer-card';
import { Tap } from '@/components/pressable';
import { Screen } from '@/components/screen';
import { SectionHeader } from '@/components/section';
import { EmptyState, Skeleton } from '@/components/states';
import { Text } from '@/components/text';
import { useFeed } from '@/hooks/use-feed';
import { useLocation } from '@/hooks/use-location';
import { usesCard } from '@/lib/cards';
import { daysLeft, greeting } from '@/lib/format';
import { CATEGORIES, type Category, type Offer } from '@/lib/types';
import { useApp } from '@/store/app';
import { useTheme } from '@/theme';

function Carousel({ offers }: { offers: Offer[] }) {
  const { width } = useWindowDimensions();
  const cardW = Math.min(width * 0.7, 300);
  return (
    <FlatList
      horizontal
      data={offers}
      keyExtractor={(o) => o.id}
      showsHorizontalScrollIndicator={false}
      snapToInterval={cardW + 14}
      decelerationRate="fast"
      contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
      renderItem={({ item }) => <OfferHeroCard offer={item} width={cardW} />}
    />
  );
}

function Rows({ offers }: { offers: Offer[] }) {
  return (
    <Animated.View entering={FadeIn} style={{ paddingHorizontal: 20 }}>
      {offers.map((o, i) => <OfferRow key={o.id} offer={o} divider={i < offers.length - 1} />)}
    </Animated.View>
  );
}

export default function Discover() {
  const t = useTheme();
  const { location, status, locate } = useLocation();
  const interests = useApp((s) => s.interests);
  const radiusKm = useApp((s) => s.radiusKm);
  const [cat, setCat] = useState<Category | 'all'>('all');

  const cats = cat === 'all' ? (interests.length ? interests : (['restaurants', 'groceries'] as Category[])) : [cat];
  const { offers: found, loading, error, reload } = useFeed(location, cats, radiusKm);
  const myCards = useApp((s) => s.cards);
  // Deals for a card you hold move to the front, otherwise the server's order stays.
  const offers = useMemo(() => [...found].sort((a, b) => Number(usesCard(b, myCards)) - Number(usesCard(a, myCards))), [found, myCards]);

  const chipOrder = useMemo(() => [...interests, ...CATEGORIES.filter((c) => !interests.includes(c) && c !== 'other')], [interests]);

  const sections = useMemo(() => {
    const top = offers.slice(0, 6);
    const shown = new Set(top.map((o) => o.id));
    const ending = offers.filter((o) => !shown.has(o.id) && (daysLeft(o) ?? 99) <= 2).slice(0, 4);
    ending.forEach((o) => shown.add(o.id));
    const closest = offers
      .filter((o) => !shown.has(o.id) && o.distanceKm != null)
      .sort((a, b) => a.distanceKm! - b.distanceKm!)
      .slice(0, 6);
    return { top, ending, closest };
  }, [offers]);

  const place = location?.city ?? (tr(status === 'locating' ? 'Locating…' : 'Current location'));

  return (
    <Screen refreshing={loading && offers.length > 0} onRefresh={reload}>
      <View style={{ paddingHorizontal: 20, flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Tap onPress={locate} scaleTo={0.97} style={{ alignSelf: 'flex-start' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon ios="location.fill" android="near_me" size={12} color={t.textSecondary} />
              <Text variant="caption" tone="secondary">{place} · {tr('{n} km', { n: radiusKm })}</Text>
              <Icon ios="chevron.down" android="expand_more" size={11} color={t.textSecondary} />
            </View>
          </Tap>
          <Text variant="hero">{greeting()}</Text>
        </View>
        <Tap onPress={() => router.push('/settings')} accessibilityLabel={tr('Settings')}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.fill, alignItems: 'center', justifyContent: 'center', marginTop: 6 }}>
            <Icon ios="person.fill" android="person" size={18} color={t.text} />
          </View>
        </Tap>
      </View>

      <AssistantBar />
      <CategoryChips value={cat} options={chipOrder} onChange={setCat} />

      {offers.length > 0 ? (
        <View style={{ paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.accent }} />
          <Text variant="caption" tone="secondary">{tr('{n} live deals found for you', { n: offers.length })}</Text>
        </View>
      ) : null}

      {status === 'denied' && !location ? (
        <EmptyState icon={{ sf: 'location', md: 'location_on' }} title={tr('Where should Pinch look?')} body={tr('Allow location so Pinch can find deals around you automatically.')} action={tr('Enable location')} onAction={locate} />
      ) : loading && offers.length === 0 ? (
        <View style={{ paddingHorizontal: 20, gap: 14 }}>
          <Skeleton height={200} />
          <Skeleton />
          <Skeleton />
        </View>
      ) : error && offers.length === 0 ? (
        <EmptyState icon={{ sf: 'wifi.slash', md: 'wifi_off' }} title={tr("Can't reach Pinch")} body={error} action={tr('Try again')} onAction={reload} />
      ) : offers.length === 0 ? (
        <EmptyState
          icon={{ sf: 'binoculars', md: 'travel_explore' }}
          title={tr('Still looking')}
          body={tr('No live deals here yet. Pinch keeps scanning and will let you know.')}
          action={tr('Widen search')}
          onAction={() => router.push('/settings')}
        />
      ) : cat !== 'all' ? (
        <Rows offers={offers} />
      ) : (
        <>
          <SectionHeader title={tr('Top picks')} subtitle={tr('Best value near you right now')} />
          <Carousel offers={sections.top} />
          {sections.ending.length ? (
            <>
              <SectionHeader title={tr('Ending soon')} />
              <Rows offers={sections.ending} />
            </>
          ) : null}
          {sections.closest.length ? (
            <>
              <SectionHeader title={tr('Around you')} />
              <Rows offers={sections.closest} />
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}
