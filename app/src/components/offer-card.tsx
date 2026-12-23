import { tr } from '@/lib/i18n';
import { router } from 'expo-router';
import { View } from 'react-native';
import { usesCard } from '@/lib/cards';
import { confirmedRecently } from '@/lib/community';
import { daysLeft, distance, expiryLabel, money, timeAgo } from '@/lib/format';
import type { Offer } from '@/lib/types';
import { useApp } from '@/store/app';
import { radius, sourceLabel, useTheme } from '@/theme';
import { Icon } from './icon';
import { OfferArt } from './offer-art';
import { Tap } from './pressable';
import { SaveButton } from './save-button';
import { Text } from './text';

const open = (o: Offer) => router.push({ pathname: '/offer/[id]', params: { id: o.id } });

/** The one loud element on a card: the deal itself. */
export function DealBadge({ text, size = 'md' }: { text: string; size?: 'sm' | 'md' }) {
  const t = useTheme();
  return (
    <View style={{ backgroundColor: t.accent, borderRadius: 6, paddingHorizontal: size === 'sm' ? 6 : 8, paddingVertical: size === 'sm' ? 2 : 4, alignSelf: 'flex-start' }}>
      <Text variant="badge" tone="onAccent" numberOfLines={1} style={size === 'sm' ? { fontSize: 11 } : undefined}>{text}</Text>
    </View>
  );
}

function MetaLine({ offer }: { offer: Offer }) {
  const exp = expiryLabel(offer);
  const urgent = (daysLeft(offer) ?? 99) <= 1;
  const confirmed = confirmedRecently(offer.community) ? tr('Confirmed {time}', { time: timeAgo(offer.community!.lastValidAt!) }) : null;
  const bits = [distance(offer.distanceKm), confirmed ?? (offer.sourceAccount?.startsWith('@') ? offer.sourceAccount : tr(sourceLabel[offer.sourceType]))]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Text variant="caption" tone="tertiary" numberOfLines={1} style={{ flexShrink: 1 }}>{bits}</Text>
      {exp ? (
        <Text variant="caption" tone={urgent ? 'accent' : 'tertiary'} numberOfLines={1} style={{ marginLeft: 'auto', paddingLeft: 8, fontWeight: urgent ? '600' : '500' }}>
          {exp}
        </Text>
      ) : null}
    </View>
  );
}

function PriceLine({ offer }: { offer: Offer }) {
  const price = money(offer.price, offer.currencyCode);
  const was = money(offer.originalPrice, offer.currencyCode);
  if (!price) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
      <Text variant="headline">{price}</Text>
      {was ? <Text variant="caption" tone="tertiary" style={{ textDecorationLine: 'line-through' }}>{was}</Text> : null}
    </View>
  );
}

/** "HNB card" under a card-only deal; orange when it's one you hold. */
function CardLine({ offer }: { offer: Offer }) {
  const mine = useApp((s) => s.cards);
  if (!offer.cards?.length) return null;
  const yours = usesCard(offer, mine);
  return (
    <Text variant="caption" tone={yours ? 'accent' : 'tertiary'} numberOfLines={1} style={{ fontWeight: yours ? '600' : '500' }}>
      {tr(yours ? 'With your {bank} card' : '{bank} card only', { bank: offer.cards.join(' / ') })}
    </Text>
  );
}

/** Confirm or report without opening the deal. */
function FeedbackButton({ offer }: { offer: Offer }) {
  const t = useTheme();
  return (
    <Tap onPress={() => router.push({ pathname: '/feedback', params: { id: offer.id } })} accessibilityRole="button" accessibilityLabel={tr('Still on, or report this deal')} hitSlop={10}>
      <Icon ios="ellipsis" android="more_horiz" size={18} color={t.textTertiary} />
    </Tap>
  );
}

/** Large card for horizontal carousels. */
export function OfferHeroCard({ offer, width }: { offer: Offer; width: number }) {
  return (
    <Tap onPress={() => open(offer)} style={{ width }} scaleTo={0.97} accessibilityLabel={`${offer.discountText} ${offer.title} at ${offer.storeName}`}>
      <View>
        <OfferArt offer={offer} style={{ height: width * 0.56, borderRadius: radius.lg }} dealSize={40} />
        <View style={{ position: 'absolute', top: 10, right: 10 }}>
          <SaveButton offer={offer} size={34} floating />
        </View>
      </View>
      <View style={{ paddingTop: 12, gap: 4 }}>
        {offer.imageUrl ? <DealBadge text={offer.discountText} /> : null}
        <Text variant="headline" numberOfLines={2}>{offer.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text variant="caption" tone="secondary" numberOfLines={1} style={{ flex: 1 }}>{offer.storeName}</Text>
          <FeedbackButton offer={offer} />
        </View>
        <PriceLine offer={offer} />
        <CardLine offer={offer} />
        <MetaLine offer={offer} />
      </View>
    </Tap>
  );
}

/** Compact list row. Separated by hairlines, not boxes. */
export function OfferRow({ offer, divider = true }: { offer: Offer; divider?: boolean }) {
  const t = useTheme();
  return (
    <Tap onPress={() => open(offer)} scaleTo={0.98} accessibilityLabel={`${offer.discountText} ${offer.title} at ${offer.storeName}`}>
      <View style={{ flexDirection: 'row', gap: 14, paddingVertical: 14, borderBottomWidth: divider ? 0.5 : 0, borderBottomColor: t.hairline }}>
        <OfferArt offer={offer} style={{ width: 76, height: 76, borderRadius: radius.md }} iconSize={24} />
        <View style={{ flex: 1, gap: 3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
            <View style={{ flex: 1, gap: 6 }}>
              <DealBadge text={offer.discountText} size="sm" />
              <Text variant="headline" numberOfLines={2}>{offer.title}</Text>
            </View>
            <View style={{ alignItems: 'center', gap: 10 }}>
              <SaveButton offer={offer} size={34} />
              <FeedbackButton offer={offer} />
            </View>
          </View>
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {offer.storeName}
            {offer.price != null ? `  ·  ${money(offer.price, offer.currencyCode)}` : ''}
          </Text>
          <CardLine offer={offer} />
          <MetaLine offer={offer} />
        </View>
      </View>
    </Tap>
  );
}
