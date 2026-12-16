import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, ScrollView, Share, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Backdrop } from '@/components/backdrop';
import { Glass } from '@/components/glass';
import { Icon } from '@/components/icon';
import { OfferArt } from '@/components/offer-art';
import { Tap } from '@/components/pressable';
import { SaveButton } from '@/components/save-button';
import { EmptyState } from '@/components/states';
import { Text } from '@/components/text';
import { api } from '@/lib/api';
import { distance, expiryLabel, money } from '@/lib/format';
import { cachedOffer } from '@/lib/offer-cache';
import type { Offer } from '@/lib/types';
import { useApp } from '@/store/app';
import { categoryMeta, radius, sourceMeta, useTheme } from '@/theme';

function openMaps(o: Offer) {
  const q = encodeURIComponent(o.storeAddress ? `${o.storeName}, ${o.storeAddress}` : o.storeName);
  const ll = o.lat != null && o.lng != null ? `${o.lat},${o.lng}` : null;
  const url =
    Platform.OS === 'ios'
      ? `maps://?q=${q}${ll ? `&ll=${ll}` : ''}`
      : ll
        ? `geo:${ll}?q=${ll}(${q})`
        : `geo:0,0?q=${q}`;
  Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${ll ?? q}`));
}

function Pill({ ios, android, label, color }: { ios: Parameters<typeof Icon>[0]['ios']; android: Parameters<typeof Icon>[0]['android']; label: string; color?: string }) {
  const t = useTheme();
  return (
    <Glass radius={radius.pill} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8 }}>
      <Icon ios={ios} android={android} size={14} color={color ?? t.textSecondary} />
      <Text variant="caption" style={{ fontSize: 13, color: color ?? t.text }}>{label}</Text>
    </Glass>
  );
}

function Action({ ios, android, label, onPress, primary }: { ios: Parameters<typeof Icon>[0]['ios']; android: Parameters<typeof Icon>[0]['android']; label: string; onPress: () => void; primary?: boolean }) {
  const t = useTheme();
  return (
    <Tap onPress={onPress} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={label}>
      <Glass radius={radius.lg} interactive tint={primary ? t.accent : undefined} style={{ paddingVertical: 14, alignItems: 'center', gap: 6 }}>
        <Icon ios={ios} android={android} size={22} color={primary ? '#fff' : t.text} />
        <Text variant="caption" tone={primary ? 'inverse' : 'primary'} style={{ fontWeight: '700' }}>{label}</Text>
      </Glass>
    </Tap>
  );
}

export default function OfferDetail() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const savedOffer = useApp((s) => s.saved[id]?.offer);
  const [offer, setOffer] = useState<Offer | undefined>(() => cachedOffer(id) ?? savedOffer);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const markUsed = useApp((s) => s.markUsed);
  const used = useApp((s) => s.used.some((u) => u.offerId === id));
  const addWatch = useApp((s) => s.addWatch);
  const watching = useApp((s) => (offer ? s.watchlist.some((w) => w.kind === 'store' && w.label.toLowerCase() === offer.storeName.toLowerCase()) : false));

  useEffect(() => {
    if (offer) return;
    api.offer(id).then(setOffer).catch(() => setFailed(true));
  }, [id, offer]);

  const Back = (
    <Tap onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} accessibilityLabel="Back">
      <Glass radius={22} interactive style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Icon ios="chevron.left" android="arrow_back" size={20} color="#fff" />
      </Glass>
    </Tap>
  );

  if (!offer) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', paddingTop: insets.top }}>
        <Backdrop />
        {failed ? (
          <EmptyState emoji="🫥" title="This deal has moved on" body="It may have expired or been removed by the store." action="Back" onAction={() => router.back()} />
        ) : (
          <ActivityIndicator color={t.accent} />
        )}
      </View>
    );
  }

  const meta = categoryMeta[offer.category];
  const price = money(offer.price, offer.currency);
  const was = money(offer.originalPrice, offer.currency);
  const exp = expiryLabel(offer);

  const copy = async () => {
    if (!offer.promoCode) return;
    await Clipboard.setStringAsync(offer.promoCode);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const share = () =>
    Share.share({
      message: `${offer.discountText} at ${offer.storeName}: ${offer.title}${offer.promoCode ? ` (code ${offer.promoCode})` : ''}\n${offer.sourceUrl}\n\nFound with Pinch`,
    });

  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        <View>
          <OfferArt offer={offer} style={{ height: 320 + insets.top }} emojiSize={140} />
          <View style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
            {Back}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Tap onPress={share} accessibilityLabel="Share deal">
                <Glass radius={22} interactive style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon ios="square.and.arrow.up" android="share" size={19} color="#fff" />
                </Glass>
              </Tap>
              <SaveButton offer={offer} size={44} />
            </View>
          </View>
          <View style={{ position: 'absolute', left: 20, bottom: 52 }}>
            <View style={{ backgroundColor: t.accent, alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7 }}>
              <Text variant="title" tone="inverse">{offer.discountText}</Text>
            </View>
          </View>
        </View>

        <Animated.View entering={FadeInDown.springify()} style={{ marginTop: -32, paddingHorizontal: 16, gap: 14 }}>
          <Glass radius={radius.xl} style={{ padding: 20, gap: 10 }}>
            <Text variant="caption" tone="accent" style={{ textTransform: 'uppercase', letterSpacing: 1, fontWeight: '700' }}>{meta.emoji} {meta.label}</Text>
            <Text variant="title" style={{ fontSize: 26 }}>{offer.title}</Text>
            <Text variant="headline" tone="secondary">{offer.storeName}</Text>
            {offer.storeAddress ? <Text tone="tertiary">{offer.storeAddress}</Text> : null}
            {price ? (
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 4 }}>
                <Text variant="hero" tone="savings">{price}</Text>
                {was ? <Text variant="headline" tone="tertiary" style={{ textDecorationLine: 'line-through' }}>{was}</Text> : null}
              </View>
            ) : null}
            {offer.description ? <Text tone="secondary" style={{ lineHeight: 21 }}>{offer.description}</Text> : null}
          </Glass>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {offer.distanceKm != null ? <Pill ios="location.fill" android="near_me" label={`${distance(offer.distanceKm)} away`} /> : null}
            {exp ? <Pill ios="clock.fill" android="schedule" label={exp} color={exp.startsWith('Ends') ? t.warning : undefined} /> : null}
            <Pill ios="link" android="link" label={`via ${sourceMeta[offer.sourceType].label}`} color={sourceMeta[offer.sourceType].color} />
          </View>

          {offer.promoCode ? (
            <Tap onPress={copy} scaleTo={0.98} accessibilityLabel={`Copy promo code ${offer.promoCode}`}>
              <Glass radius={radius.lg} interactive style={{ padding: 16, flexDirection: 'row', alignItems: 'center', borderStyle: 'dashed', borderWidth: 1.5, borderColor: t.accent }}>
                <View style={{ flex: 1 }}>
                  <Text variant="caption" tone="secondary">Promo code</Text>
                  <Text variant="title" style={{ letterSpacing: 2 }}>{offer.promoCode}</Text>
                </View>
                <Icon ios={copied ? 'checkmark.circle.fill' : 'doc.on.doc.fill'} android={copied ? 'check_circle' : 'content_copy'} size={24} color={copied ? t.savings : t.accent} />
                <Text variant="caption" style={{ marginLeft: 6, fontWeight: '700', color: copied ? t.savings : t.accent }}>{copied ? 'Copied' : 'Copy'}</Text>
              </Glass>
            </Tap>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Action ios="arrow.triangle.turn.up.right.diamond.fill" android="directions" label="Directions" onPress={() => openMaps(offer)} primary />
            <Action ios="safari.fill" android="open_in_new" label="View source" onPress={() => void WebBrowser.openBrowserAsync(offer.sourceUrl)} />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Action
              ios={used ? 'checkmark.seal.fill' : 'checkmark.seal'}
              android="verified"
              label={used ? 'Used — nice!' : 'I used this'}
              onPress={() => {
                markUsed(offer);
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              }}
            />
            <Action
              ios={watching ? 'bell.fill' : 'bell.badge'}
              android="notifications_active"
              label={watching ? 'Watching store' : 'Watch store'}
              onPress={() => addWatch({ kind: 'store', label: offer.storeName, category: offer.category })}
            />
          </View>

          {offer.conditions || offer.tags.length ? (
            <Glass radius={radius.lg} style={{ padding: 16, gap: 8 }}>
              <Text variant="headline">Good to know</Text>
              {offer.conditions ? <Text tone="secondary">{offer.conditions}</Text> : null}
              {offer.tags.length ? <Text variant="caption" tone="tertiary">{offer.tags.map((x) => `#${x}`).join('  ')}</Text> : null}
            </Glass>
          ) : null}

          <Text variant="caption" tone="tertiary" style={{ textAlign: 'center', marginTop: 4 }}>
            Found automatically by Pinch. Always confirm terms with the store.
          </Text>
        </Animated.View>
      </ScrollView>
    </View>
  );
}
