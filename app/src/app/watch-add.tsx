import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip } from '@/components/chips';
import { Glass } from '@/components/glass';
import { Tap } from '@/components/pressable';
import { Text } from '@/components/text';
import type { WatchKind } from '@/lib/types';
import { useApp } from '@/store/app';
import { radius, useTheme } from '@/theme';

const KINDS: { value: WatchKind; label: string; emoji: string; hint: string }[] = [
  { value: 'product', label: 'Product', emoji: '🛍️', hint: 'e.g. Pizza, Milk, AirPods' },
  { value: 'store', label: 'Store', emoji: '🏪', hint: 'e.g. your favourite supermarket' },
  { value: 'brand', label: 'Brand', emoji: '🏷️', hint: 'e.g. Nike, Starbucks' },
];

export default function WatchAdd() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const addWatch = useApp((s) => s.addWatch);
  const [kind, setKind] = useState<WatchKind>('product');
  const [label, setLabel] = useState('');
  const hint = KINDS.find((k) => k.value === kind)!.hint;

  const save = () => {
    if (!label.trim()) return;
    addWatch({ kind, label });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (router.canGoBack()) router.back();
    else router.replace('/saved');
  };

  return (
    <View style={{ padding: 20, paddingTop: 28, paddingBottom: insets.bottom + 20, gap: 16, backgroundColor: Platform.OS === 'android' ? t.background : 'transparent' }}>
      <Text variant="title">Watch for deals</Text>
      <Text tone="secondary">Pinch checks the web and social media every few hours and alerts you the moment something drops.</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {KINDS.map((k) => <Chip key={k.value} label={k.label} emoji={k.emoji} active={kind === k.value} onPress={() => setKind(k.value)} />)}
      </View>
      <Glass radius={radius.lg} style={{ paddingHorizontal: 16, height: 54, justifyContent: 'center' }}>
        <TextInput
          autoFocus
          value={label}
          onChangeText={setLabel}
          placeholder={hint}
          placeholderTextColor={t.textTertiary}
          onSubmitEditing={save}
          returnKeyType="done"
          maxLength={80}
          style={{ color: t.text, fontSize: 17 }}
        />
      </Glass>
      <Tap onPress={save} disabled={!label.trim()}>
        <View style={{ backgroundColor: t.accent, opacity: label.trim() ? 1 : 0.5, borderRadius: radius.pill, paddingVertical: 15, alignItems: 'center' }}>
          <Text variant="headline" tone="inverse">Start watching</Text>
        </View>
      </Tap>
    </View>
  );
}
