import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { distance, expiryLabel, daysLeft, money } from '@/lib/format';
import type { Offer } from '@/lib/types';
import { radius, sourceMeta, space, useTheme } from '@/theme';
import { Glass } from './glass';
import { OfferArt } from './offer-art';
import { Tap } from './pressable';
import { SaveButton } from './save-button';
import { Text } from './text';

const open = (o: Offer) => router.push({ pathname: '/offer/[id]', params: { id: o.id } });

function Badge({ text }: { text: string }) {
  return (
    <View style={styles.badge}>
      <Text variant="badge" tone="inverse" numberOfLines={1}>{text}</Text>
    </View>
  );
}

function Meta({ offer }: { offer: Offer }) {
  const t = useTheme();
  const exp = expiryLabel(offer);
  const urgent = (daysLeft(offer) ?? 99) <= 1;
  const bits = [distance(offer.distanceKm), sourceMeta[offer.sourceType].label].filter(Boolean);
  return (
    <View style={styles.metaRow}>
      <View style={[styles.dot, { backgroundColor: sourceMeta[offer.sourceType].color }]} />
      <Text variant="caption" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>{bits.join(' · ')}</Text>
      {exp ? (
        <Text variant="caption" numberOfLines={1} style={{ color: urgent ? t.warning : t.textSecondary, marginLeft: 'auto', paddingLeft: 6, fontWeight: urgent ? '700' : '500' }}>
          {exp}
        </Text>
      ) : null}
    </View>
  );
}

/** Big glass card for carousels. */
export function OfferHeroCard({ offer, width }: { offer: Offer; width: number }) {
  const price = money(offer.price, offer.currency);
  const was = money(offer.originalPrice, offer.currency);
  return (
    <Tap onPress={() => open(offer)} style={{ width }} accessibilityLabel={`${offer.discountText} ${offer.title} at ${offer.storeName}`}>
      <Glass radius={radius.xl} style={{ padding: 8 }}>
        <View>
          <OfferArt offer={offer} style={{ height: 150, borderRadius: radius.lg }} emojiSize={72} />
          <View style={styles.heroTop}>
            <Badge text={offer.discountText} />
            <SaveButton offer={offer} />
          </View>
        </View>
        <View style={{ padding: space.md, gap: 6 }}>
          <Text variant="headline" numberOfLines={2}>{offer.title}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
            <Text variant="caption" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>{offer.storeName}</Text>
            {price ? <Text variant="headline" tone="savings">{price}</Text> : null}
            {was ? <Text variant="caption" tone="tertiary" style={{ textDecorationLine: 'line-through' }}>{was}</Text> : null}
          </View>
          <Meta offer={offer} />
        </View>
      </Glass>
    </Tap>
  );
}

/** Compact glass row for lists. */
export function OfferRow({ offer }: { offer: Offer }) {
  const price = money(offer.price, offer.currency);
  return (
    <Tap onPress={() => open(offer)} scaleTo={0.98} accessibilityLabel={`${offer.discountText} ${offer.title} at ${offer.storeName}`}>
      <Glass radius={radius.lg} style={styles.row}>
        <View>
          <OfferArt offer={offer} style={{ width: 84, height: 84, borderRadius: radius.md }} emojiSize={38} />
          <View style={styles.rowBadge}>
            <Text style={{ fontSize: 10, fontWeight: '800', color: '#fff' }} numberOfLines={1}>{offer.discountText}</Text>
          </View>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="headline" numberOfLines={2} style={{ fontSize: 15 }}>{offer.title}</Text>
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {offer.storeName}{price ? `  ·  ${price}` : ''}
          </Text>
          <Meta offer={offer} />
        </View>
        <SaveButton offer={offer} size={32} onArt={false} />
      </Glass>
    </Tap>
  );
}

const styles = StyleSheet.create({
  badge: { backgroundColor: '#FF3D71', paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, maxWidth: 170 },
  heroTop: { position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: 10 },
  rowBadge: { position: 'absolute', bottom: 6, left: 6, right: 6, backgroundColor: 'rgba(255,61,113,0.95)', borderRadius: 8, paddingVertical: 2, alignItems: 'center' },
});
