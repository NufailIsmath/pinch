import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, View } from 'react-native';
import { AccountSection } from '@/components/account-section';
import { Button } from '@/components/button';
import { Card } from '@/components/glass';
import { Icon } from '@/components/icon';
import { Tap } from '@/components/pressable';
import { Text } from '@/components/text';
import { API_URL } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { refreshPlan, type ProReason } from '@/lib/plan';
import { buyPro, proPackages, restorePro, type ProPackage } from '@/lib/purchases';
import { useApp } from '@/store/app';
import { useTheme } from '@/theme';

const WHY: Record<ProReason, string> = {
  search: "You've used today's free searches.",
  saved: 'Basic keeps 5 saved deals.',
  watch: 'Basic watches 1 thing at a time.',
  cards: 'Choosing your bank cards is part of Pinch Pro.',
};

const BENEFITS = ['Unlimited AI and voice searches', 'Unlimited saved deals', 'Watch as many shops and products as you like', 'Flash deals: alerts an hour before everyone else', 'My bank cards: see the offers you can use first'];

/** The paywall. Prices and periods come from the App Store / Play Store. */
export default function Pro() {
  const t = useTheme();
  const { why } = useLocalSearchParams<{ why?: ProReason }>();
  const account = useApp((s) => s.account);
  const pro = useApp((s) => !!s.plan?.pro);
  const [packages, setPackages] = useState<ProPackage[] | null>(null);
  const [busy, setBusy] = useState(false);
  const authId = account?.authId ?? null;

  useEffect(() => {
    proPackages(authId)
      .then(setPackages)
      .catch(() => setPackages([]));
  }, [authId]);

  /** The server hears from the store a few seconds after the phone does. */
  const unlocked = async () => {
    const open = () => {
      const plan = useApp.getState().plan;
      useApp.getState().setPlan({ billing: true, ...plan, pro: true, limits: null, searchesLeft: null });
    };
    open();
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      if ((await refreshPlan())?.pro) return;
      open();
    }
  };

  const run = async (action: () => Promise<boolean>, nothing?: string) => {
    setBusy(true);
    try {
      if (await action()) {
        void unlocked();
        Alert.alert('Pinch Pro', tr('You have Pinch Pro. Thank you!'));
        if (router.canGoBack()) router.back();
      } else if (nothing) {
        Alert.alert('Pinch Pro', nothing);
      }
    } catch (e) {
      Alert.alert(tr('Something went wrong'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  /** A purchase belongs to an account, so it can follow the shopper to another phone. */
  const signedIn = (action: (authId: string) => Promise<boolean>, nothing?: string) => {
    if (authId) void run(() => action(authId), nothing);
    else Alert.alert('Pinch Pro', tr('Sign in first, so Pinch Pro follows you to every phone.'));
  };

  return (
    <ScrollView style={{ backgroundColor: Platform.OS === 'ios' ? 'transparent' : t.background }} contentContainerStyle={{ paddingVertical: 28, gap: 22 }}>
      <View style={{ paddingHorizontal: 20, gap: 6 }}>
        <Text variant="title">Pinch Pro</Text>
        {why && WHY[why] ? <Text tone="secondary">{tr(WHY[why])}</Text> : null}
      </View>

      <View style={{ paddingHorizontal: 20, gap: 12 }}>
        {BENEFITS.map((b) => (
          <View key={b} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Icon ios="checkmark" android="check" size={18} color={t.accent} />
            <Text style={{ flex: 1 }}>{tr(b)}</Text>
          </View>
        ))}
      </View>

      {pro ? (
        <Text style={{ paddingHorizontal: 20 }} variant="headline">{tr('You have Pinch Pro. Thank you!')}</Text>
      ) : (
        <>
          <View style={{ paddingHorizontal: 20, gap: 12 }}>
            {packages === null ? <ActivityIndicator color={t.textTertiary} /> : null}
            {packages?.map((p) => (
              <Card key={p.id} style={{ padding: 16, gap: 10 }}>
                <View style={{ gap: 2 }}>
                  <Text variant="headline">{tr(p.period === 'month' ? 'Pinch Pro, monthly' : 'Pinch Pro, annual')}</Text>
                  <Text tone="secondary">{tr(p.period === 'month' ? '{price} per month' : '{price} per year', { price: p.price })}</Text>
                </View>
                <Button block label={tr('Subscribe')} disabled={busy} onPress={() => signedIn((id) => buyPro(id, p.pack as never))} />
              </Card>
            ))}
            {packages?.length === 0 ? <Text tone="secondary">{tr('Plans can’t be loaded right now. Please try again later.')}</Text> : null}
            <Button block kind="secondary" label={tr('Restore purchases')} disabled={busy} onPress={() => signedIn(restorePro, tr('No previous purchase was found.'))} />
          </View>
          {account ? null : (
            <View style={{ gap: 10 }}>
              <Text variant="caption" tone="secondary" style={{ paddingHorizontal: 20 }}>{tr('Sign in first, so Pinch Pro follows you to every phone.')}</Text>
              <AccountSection />
            </View>
          )}
        </>
      )}

      <View style={{ paddingHorizontal: 20, gap: 12 }}>
        <Text variant="caption" tone="tertiary" style={{ lineHeight: 18 }}>
          {tr(
            Platform.OS === 'android'
              ? 'Payment is charged to your Google Play account. The subscription renews automatically unless cancelled at least 24 hours before the period ends. Manage or cancel it in Google Play.'
              : 'Payment is charged to your Apple ID at confirmation. The subscription renews automatically unless cancelled at least 24 hours before the period ends. Manage or cancel it in your App Store account settings.',
          )}
        </Text>
        <View style={{ flexDirection: 'row', gap: 20 }}>
          {([['Terms of Use (EULA)', 'terms'], ['Privacy Policy', 'privacy']] as const).map(([label, path]) => (
            <Tap key={path} onPress={() => void WebBrowser.openBrowserAsync(`${API_URL}/${path}`)} accessibilityRole="link">
              <Text variant="caption" tone="secondary" style={{ textDecorationLine: 'underline' }}>{tr(label)}</Text>
            </Tap>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}
