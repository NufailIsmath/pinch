import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AssistantBar } from '@/components/assistant-bar';
import { CategoryChips } from '@/components/chips';
import { Glass } from '@/components/glass';
import { Icon } from '@/components/icon';
import { OfferHeroCard, OfferRow } from '@/components/offer-card';
import { Tap } from '@/components/pressable';
import { Screen } from '@/components/screen';
import { SectionHeader } from '@/components/section';
import { EmptyState, Skeleton } from '@/components/states';
import { Text } from '@/components/text';
import { useFeed } from '@/hooks/use-feed';
import { useLocation } from '@/hooks/use-location';
import { daysLeft, greeting } from '@/lib/format';
import { CATEGORIES, type Category, type Offer } from '@/lib/types';
import { useApp } from '@/store/app';
import { radius, useTheme } from '@/theme';

const SOCIAL = new Set(['instagram', 'facebook', 'tiktok', 'x']);

function Carousel({ offers }: { offers: Offer[] }) {
  const { width } = useWindowDimensions();
  const cardW = Math.min(width * 0.74, 320);
  return (
    <FlatList
      horizontal
      data={offers}
      keyExtractor={(o) => o.id}
      showsHorizontalScrollIndicator={false}
      snapToInterval={cardW + 12}
      decelerationRate="fast"
      contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
      renderItem={({ item }) => <OfferHeroCard offer={item} width={cardW} />}
    />
  );
}

function Rows({ offers }: { offers: Offer[] }) {
  return (
    <View style={{ paddingHorizontal: 20, gap: 10 }}>
      {offers.map((o, i) => (
        <Animated.View key={o.id} entering={FadeInDown.delay(i * 40).springify()}>
          <OfferRow offer={o} />
        </Animated.View>
      ))}
    </View>
  );
}

export default function Discover() {
  const t = useTheme();
  const { location, status, locate } = useLocation();
  const interests = useApp((s) => s.interests);
  const radiusKm = useApp((s) => s.radiusKm);
  const [cat, setCat] = useState<Category | 'all'>('all');

  const cats = cat === 'all' ? (interests.length ? interests : (['restaurants', 'groceries'] as Category[])) : [cat];
  const { offers, loading, error, reload } = useFeed(location, cats, radiusKm);

  const chipOrder = useMemo(
    () => [...interests, ...CATEGORIES.filter((c) => !interests.includes(c) && c !== 'other')],
    [interests],
  );

  const sections = useMemo(() => {
    const top = offers.slice(0, 8);
    const ending = offers.filter((o) => (daysLeft(o) ?? 99) <= 2).slice(0, 5);
    const closest = [...offers].filter((o) => o.distanceKm != null).sort((a, b) => a.distanceKm! - b.distanceKm!).slice(0, 5);
    const social = offers.filter((o) => SOCIAL.has(o.sourceType)).slice(0, 8);
    return { top, ending, closest, social };
  }, [offers]);

  const place = location?.city ?? (status === 'locating' ? 'Locating…' : 'Near you');

  return (
    <Screen refreshing={loading && offers.length > 0} onRefresh={reload}>
      {/* Header */}
      <View style={{ paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Tap onPress={locate} haptic scaleTo={0.97} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
            <Icon ios="location.fill" android="location_on" size={13} color={t.accent} />
            <Text variant="caption" tone="secondary" style={{ fontSize: 13 }}>{place} · {radiusKm} km</Text>
          </Tap>
          <Text variant="hero" style={{ marginTop: 2 }}>{greeting()}</Text>
        </View>
        <Tap onPress={() => router.push('/settings')} accessibilityLabel="Settings">
          <Glass radius={22} interactive style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Icon ios="slider.horizontal.3" android="tune" size={20} color={t.text} />
          </Glass>
        </Tap>
      </View>

      {/* Status pill */}
      {offers.length > 0 ? (
        <View style={{ paddingHorizontal: 20 }}>
          <Glass radius={radius.pill} style={{ alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.savings }} />
            <Text variant="caption">Pinch found {offers.length} live deals for you</Text>
          </Glass>
        </View>
      ) : null}

      <AssistantBar />
      <CategoryChips value={cat} options={chipOrder} onChange={setCat} />

      {status === 'denied' && !location ? (
        <EmptyState
          emoji="📍"
          title="Where should Pinch look?"
          body="Allow location so Pinch can hunt deals around you automatically."
          action="Enable location"
          onAction={locate}
        />
      ) : loading && offers.length === 0 ? (
        <View style={{ paddingHorizontal: 20, gap: 10 }}>
          <Skeleton height={250} />
          <Skeleton />
          <Skeleton />
        </View>
      ) : error && offers.length === 0 ? (
        <EmptyState emoji="📡" title="Can't reach Pinch" body={error} action="Try again" onAction={reload} />
      ) : offers.length === 0 ? (
        <EmptyState
          emoji="🕵️"
          title="Hunting in progress"
          body="No live deals here yet. Pinch keeps scanning the web and socials and will alert you."
          action="Widen search"
          onAction={() => router.push('/settings')}
        />
      ) : cat !== 'all' ? (
        <>
          <SectionHeader title="Best right now" subtitle="Ranked by savings, distance and urgency" />
          <Rows offers={offers} />
        </>
      ) : (
        <>
          <SectionHeader title="Top picks" subtitle="Biggest wins near you" />
          <Carousel offers={sections.top} />
          {sections.ending.length ? (
            <>
              <SectionHeader title="Ending soon ⏳" subtitle="Grab these before they're gone" />
              <Rows offers={sections.ending} />
            </>
          ) : null}
          {sections.social.length ? (
            <>
              <SectionHeader title="Trending on social" subtitle="Spotted on Instagram, TikTok & Facebook" />
              <Carousel offers={sections.social} />
            </>
          ) : null}
          <SectionHeader title="Closest to you" subtitle="Walkable savings" />
          <Rows offers={sections.closest} />
        </>
      )}
    </Screen>
  );
}
