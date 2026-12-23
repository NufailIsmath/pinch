import * as Linking from 'expo-linking';
import { Platform, View } from 'react-native';
import { Button } from '@/components/button';
import { Text } from '@/components/text';
import { tr } from '@/lib/i18n';
import { showPro } from '@/lib/plan';
import { useApp } from '@/store/app';

const MANAGE = Platform.OS === 'android' ? 'https://play.google.com/store/account/subscriptions' : 'https://apps.apple.com/account/subscriptions';

/** Pinch Pro in Settings. Hidden until the server has billing set up. */
export function ProSection() {
  const plan = useApp((s) => s.plan);
  if (!plan?.billing) return null;
  return (
    <View style={{ gap: 10, paddingHorizontal: 20 }}>
      <View style={{ gap: 4 }}>
        <Text variant="headline">Pinch Pro</Text>
        <Text variant="caption" tone="tertiary">
          {plan.pro ? tr('You have Pinch Pro. Thank you!') : plan.searchesLeft != null ? tr('{n} free searches left today', { n: plan.searchesLeft }) : tr('Unlimited searches, watches and saved deals')}
        </Text>
      </View>
      <Button
        block
        kind={plan.pro ? 'secondary' : undefined}
        label={tr(plan.pro ? 'Manage subscription' : 'See Pinch Pro')}
        onPress={() => (plan.pro ? void Linking.openURL(MANAGE) : showPro())}
      />
    </View>
  );
}
