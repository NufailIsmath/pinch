import { tr } from '@/lib/i18n';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip } from '@/components/chips';
import { Button } from '@/components/button';
import { Text } from '@/components/text';
import type { WatchKind } from '@/lib/types';
import { watch } from '@/lib/plan';
import { radius, useTheme } from '@/theme';

const KINDS: { value: WatchKind; label: string; hint: string }[] = [
  { value: 'product', label: 'Product', hint: 'Pizza, milk, headphones…' },
  { value: 'store', label: 'Store', hint: 'Your local supermarket…' },
  { value: 'brand', label: 'Brand', hint: 'A brand you love…' },
];

export default function WatchAdd() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [kind, setKind] = useState<WatchKind>('product');
  const [label, setLabel] = useState('');
  const hint = KINDS.find((k) => k.value === kind)!.hint;

  const save = () => {
    if (!label.trim()) return;
    // Over the Basic limit the paywall opens on top of this sheet.
    if (!watch({ kind, label })) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (router.canGoBack()) router.back();
    else router.replace('/saved');
  };

  return (
    <View style={{ padding: 20, paddingTop: 28, paddingBottom: insets.bottom + 20, gap: 16, backgroundColor: Platform.OS === 'ios' ? 'transparent' : t.background }}>
      <Text variant="title">{tr('Watch for deals')}</Text>
      <Text tone="secondary">{tr('Pinch checks every few hours and notifies you when a new deal appears.')}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {KINDS.map((k) => <Chip key={k.value} label={tr(k.label)} active={kind === k.value} onPress={() => setKind(k.value)} />)}
      </View>
      <View style={{ paddingHorizontal: 16, height: 52, justifyContent: 'center', borderRadius: radius.md, backgroundColor: t.fill }}>
        <TextInput
          autoFocus
          value={label}
          onChangeText={setLabel}
          placeholder={tr(hint)}
          placeholderTextColor={t.textTertiary}
          onSubmitEditing={save}
          returnKeyType="done"
          maxLength={80}
          style={{ color: t.text, fontSize: 17 }}
        />
      </View>
      <Button block label={tr('Start watching')} onPress={save} disabled={!label.trim()} />
    </View>
  );
}
