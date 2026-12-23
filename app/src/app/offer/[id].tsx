import { tr } from '@/lib/i18n';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Backdrop } from '@/components/backdrop';
import { Button } from '@/components/button';
import { Glass } from '@/components/glass';
import { Icon } from '@/components/icon';
import { OfferArt } from '@/components/offer-art';
import { DealBadge } from '@/components/offer-card';
import { Tap } from '@/components/pressable';
import { SaveButton } from '@/components/save-button';
import { ReportDeal } from '@/components/report-deal';
import { StillOn, sendVote } from '@/components/still-on';
import { StoreMap } from '@/components/store-map';
import { EmptyState } from '@/components/states';
import { Text } from '@/components/text';
import { api } from '@/lib/api';
import { usesCard } from '@/lib/cards';
import { endedByCommunity } from '@/lib/community';
import { daysLeft, distance, expiryLabel, money, timeAgo } from '@/lib/format';
import { openStatus, weekRows } from '@/lib/hours';
import { cachedOffer } from '@/lib/offer-cache';
import type { Offer } from '@/lib/types';
import { useApp } from '@/store/app';
import { categoryMeta, radius, sourceLabel, useTheme } from '@/theme';

function openMaps(o: Offer) {
  api.track(o.id, 'directions', useApp.getState().deviceId);
  const q = encodeURIComponent(o.storeAddress ? `${o.storeName}, ${o.storeAddress}` : o.storeName);
  const ll = o.lat != null && o.lng != null ? `${o.lat},${o.lng}` : null;
  const url = Platform.OS === 'ios' ? `maps://?q=${q}${ll ? `&ll=${ll}` : ''}` : ll ? `geo:${ll}?q=${ll}(${q})` : `geo:0,0?q=${q}`;
  Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${ll ?? q}`));
}

type Glyph = { sf: SFSymbol; md: AndroidSymbol };

/** Grouped list row, iOS Settings style. */
function InfoRow({ icon, label, value, accent, onPress, last }: { icon: Glyph; label: string; value?: string; accent?: boolean; onPress?: () => void; last?: boolean }) {
  const t = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: t.hairline }}>
      <Icon ios={icon.sf} android={icon.md} size={18} color={t.textSecondary} />
      <Text style={{ flex: 1 }}>{label}</Text>
      {value ? <Text tone={accent ? 'accent' : 'secondary'} style={accent ? { fontWeight: '600' } : undefined}>{value}</Text> : null}
      {onPress ? <Icon ios="chevron.right" android="chevron_right" size={13} color={t.textTertiary} /> : null}
    </View>
  );
  return onPress ? <Tap onPress={onPress} scaleTo={0.99}>{body}</Tap> : body;
}

/** "Open until 22:00" at a glance; tap for the whole week. */
function HoursRow({ hours }: { hours: string[] }) {
  const t = useTheme();
  const [expanded, setExpanded] = useState(false);
  const status = openStatus(hours);
  if (!status) return null;
  const tone = status.closingSoon ? 'accent' : status.open ? 'primary' : 'secondary';
  return (
    <View style={{ borderBottomWidth: 0.5, borderBottomColor: t.hairline }}>
      <Tap onPress={() => setExpanded((v) => !v)} scaleTo={0.99} accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={tr('Opening hours. {status}', { status: status.label })}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 }}>
          <Icon ios="storefront" android="storefront" size={18} color={t.textSecondary} />
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {status.open ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: status.closingSoon ? t.accent : t.ink }} /> : null}
            <Text tone={tone} style={status.open ? { fontWeight: '600' } : undefined}>{status.label}</Text>
          </View>
          <Text tone="secondary">{tr('Hours')}</Text>
          <Icon ios={expanded ? 'chevron.up' : 'chevron.down'} android={expanded ? 'expand_less' : 'expand_more'} size={13} color={t.textTertiary} />
        </View>
      </Tap>
      {expanded ? (
        <View style={{ paddingLeft: 30, paddingBottom: 12, gap: 6 }}>
          {weekRows(hours).map((r) => (
            <View key={r.day} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="caption" tone={r.today ? 'primary' : 'secondary'} style={r.today ? { fontWeight: '600' } : undefined}>{r.day}</Text>
              <Text variant="caption" tone={r.today ? 'primary' : 'secondary'} style={r.today ? { fontWeight: '600' } : undefined}>{r.text}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function RoundButton({ icon, label, onPress }: { icon: Glyph; label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Tap onPress={onPress} accessibilityLabel={label}>
      <Glass interactive style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
        <Icon ios={icon.sf} android={icon.md} size={17} color={t.text} />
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
  const myCards = useApp((s) => s.cards);
  const markUsed = useApp((s) => s.markUsed);
  const used = useApp((s) => s.used.some((u) => u.offerId === id));
  const addWatch = useApp((s) => s.addWatch);
  const watching = useApp((s) => (offer ? s.watchlist.some((w) => w.kind === 'store' && w.label.toLowerCase() === offer.storeName.toLowerCase()) : false));

  useEffect(() => {
    if (offer) return;
    api.offer(id).then(setOffer).catch(() => setFailed(true));
  }, [id, offer]);

  useEffect(() => {
    api.track(id, 'view', useApp.getState().deviceId);
  }, [id]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (!offer) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', paddingTop: insets.top }}>
        <Backdrop />
        {failed ? (
          <EmptyState icon={{ sf: 'clock.badge.xmark', md: 'event_busy' }} title={tr('This deal has ended')} body={tr('It may have expired or been removed by the store.')} action={tr('Go back')} onAction={back} />
        ) : (
          <ActivityIndicator color={t.textSecondary} />
        )}
      </View>
    );
  }

  const meta = categoryMeta[offer.category];
  const price = money(offer.price, offer.currency);
  const was = money(offer.originalPrice, offer.currency);
  const exp = expiryLabel(offer);
  const urgent = (daysLeft(offer) ?? 99) <= 1;

  const copy = async () => {
    if (!offer.promoCode) return;
    await Clipboard.setStringAsync(offer.promoCode);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const ended = endedByCommunity(offer.community);

  /** A link with a preview card (WhatsApp, iMessage…); falls back to plain text when offline. */
  const shareText = async () => {
    try {
      return (await api.shareLink(offer.id)).text;
    } catch {
      return `${offer.discountText} at ${offer.storeName}: ${offer.title}${offer.promoCode ? ` (code ${offer.promoCode})` : ''}\n${offer.sourceUrl}`;
    }
  };
  const share = async () => {
    await Share.share({ message: await shareText() });
  };
  const sendOnWhatsApp = async () => {
    const message = await shareText();
    const text = encodeURIComponent(message);
    // The app if it's installed, else the wa.me web link, else the phone's own share sheet (iPads).
    try {
      if (await Linking.canOpenURL('whatsapp://send')) return void (await Linking.openURL(`whatsapp://send?text=${text}`));
      await Linking.openURL(`https://wa.me/?text=${text}`);
    } catch {
      await Share.share({ message }).catch(() => {});
    }
  };
  const useDeal = () => {
    markUsed(offer);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    // Using it is the best confirmation there is.
    if (useApp.getState().votes[offer.id] !== 'ended') {
      void sendVote(offer, 'valid').then((c) => c && setOffer({ ...offer, community: c }));
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 110 }} showsVerticalScrollIndicator={false}>
        <OfferArt
          offer={offer}
          style={{ height: (offer.imageUrl ? 280 : 210) + insets.top, paddingTop: insets.top + 64 }}
          dealSize={64}
        />

        <View style={{ padding: 20, gap: 8 }}>
          {ended ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Icon ios="exclamationmark.circle.fill" android="error" size={16} color={t.accent} />
              <Text variant="caption" tone="accent" style={{ fontWeight: '600' }}>{tr('Shoppers say this deal has ended')}</Text>
            </View>
          ) : null}
          <Text variant="overline" tone="tertiary">{tr(meta.label)} · {offer.storeName}</Text>
          <Text variant="hero" style={{ fontSize: 28, lineHeight: 33 }}>{offer.title}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 }}>
            {offer.imageUrl ? <DealBadge text={offer.discountText} /> : null}
            {price ? <Text variant="title">{price}</Text> : null}
            {was ? <Text tone="tertiary" style={{ textDecorationLine: 'line-through' }}>{was}</Text> : null}
          </View>
          {offer.description ? <Text tone="secondary" style={{ lineHeight: 22, marginTop: 6 }}>{offer.description}</Text> : null}
        </View>

        {offer.promoCode ? (
          <View style={{ paddingHorizontal: 20, marginBottom: 8 }}>
            <Tap onPress={copy} scaleTo={0.98} accessibilityLabel={tr('Copy promo code {code}', { code: offer.promoCode })}>
              <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: t.accent, backgroundColor: t.accentSoft }}>
                <View style={{ flex: 1 }}>
                  <Text variant="caption" tone="secondary">{tr('Promo code')}</Text>
                  <Text variant="title" style={{ letterSpacing: 2 }}>{offer.promoCode}</Text>
                </View>
                <Text variant="headline" tone="accent">{tr(copied ? 'Copied' : 'Copy')}</Text>
              </View>
            </Tap>
          </View>
        ) : null}

        {offer.lat != null && offer.lng != null ? (
          <View style={{ paddingHorizontal: 20, marginTop: 8, marginBottom: 4 }}>
            <StoreMap
              lat={offer.lat}
              lng={offer.lng}
              name={offer.storeName}
              address={offer.storeAddress}
              distanceLabel={distance(offer.distanceKm)}
              onPress={() => openMaps(offer)}
            />
          </View>
        ) : null}

        <View style={{ paddingHorizontal: 20 }}>
          {exp ? <InfoRow icon={{ sf: 'clock', md: 'schedule' }} label={tr('Valid')} value={exp} accent={urgent} /> : null}
          {offer.cards?.length ? (
            <InfoRow icon={{ sf: 'creditcard', md: 'credit_card' }} label={tr(usesCard(offer, myCards) ? 'With your card' : 'Card needed')} value={offer.cards.join(' / ')} accent={usesCard(offer, myCards)} />
          ) : null}
          {offer.hours ? <HoursRow hours={offer.hours} /> : null}
          {offer.distanceKm != null && (offer.lat == null || offer.lng == null) ? (
            <InfoRow icon={{ sf: 'location', md: 'near_me' }} label={offer.storeAddress ?? tr('Distance')} value={distance(offer.distanceKm) ?? undefined} onPress={() => openMaps(offer)} />
          ) : null}
          <View style={{ marginVertical: 12 }}>
            <StillOn offer={offer} onCommunity={(community) => setOffer({ ...offer, community })} />
          </View>
          <InfoRow
            icon={{ sf: 'link', md: 'link' }}
            label={tr(offer.sourceAccount ? 'Posted on {source}' : 'Found on {source}', { source: tr(sourceLabel[offer.sourceType]) })}
            value={offer.sourceAccount ?? undefined}
            onPress={() => void WebBrowser.openBrowserAsync(offer.sourceUrl)}
          />
          <InfoRow
            icon={{ sf: watching ? 'bell.fill' : 'bell', md: 'notifications_none' }}
            label={tr(watching ? 'Watching {name}' : 'Watch {name}', { name: offer.storeName })}
            onPress={watching ? undefined : () => addWatch({ kind: 'store', label: offer.storeName, category: offer.category })}
          />
          <InfoRow
            icon={{ sf: used ? 'checkmark.circle.fill' : 'checkmark.circle', md: 'check_circle' }}
            label={tr(used ? 'Marked as used' : 'I used this deal')}
            onPress={used ? undefined : useDeal}
          />
          <InfoRow icon={{ sf: 'paperplane', md: 'send' }} label={tr('Send on WhatsApp')} onPress={() => void sendOnWhatsApp()} last />
          {offer.conditions ? <Text variant="caption" tone="tertiary" style={{ marginTop: 16, lineHeight: 18 }}>{offer.conditions}</Text> : null}
          <Text variant="caption" tone="tertiary" style={{ marginTop: 8 }}>{tr('AI-summarized from public posts—verify terms in store')} · {tr('Found {time}', { time: timeAgo(offer.foundAt) })}</Text>
          <View style={{ marginTop: 14 }}>
            <ReportDeal offerId={offer.id} />
          </View>
        </View>
      </ScrollView>

      {/* Floating controls */}
      <View style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
        <RoundButton icon={{ sf: 'chevron.left', md: 'arrow_back' }} label={tr('Back')} onPress={back} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <RoundButton icon={{ sf: 'square.and.arrow.up', md: 'share' }} label={tr('Share deal')} onPress={() => void share()} />
          <SaveButton offer={offer} size={40} floating />
        </View>
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 16, backgroundColor: t.background, borderTopWidth: 0.5, borderTopColor: t.hairline }}>
        <Button label={tr('Get directions')} icon={{ sf: 'arrow.triangle.turn.up.right.diamond', md: 'directions' }} onPress={() => openMaps(offer)} block />
      </View>
    </View>
  );
}
