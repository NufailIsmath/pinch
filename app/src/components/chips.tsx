import { ScrollView, View } from 'react-native';
import type { Category } from '@/lib/types';
import { categoryMeta, radius, useTheme } from '@/theme';
import { Glass } from './glass';
import { Tap } from './pressable';
import { Text } from './text';

export function Chip({ label, active, onPress, emoji }: { label: string; active?: boolean; onPress: () => void; emoji?: string }) {
  const t = useTheme();
  return (
    <Tap onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }}>
      <Glass radius={radius.pill} interactive tint={active ? t.accent : undefined} style={{ paddingHorizontal: 14, paddingVertical: 9, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        {emoji ? <Text style={{ fontSize: 15 }}>{emoji}</Text> : null}
        <Text variant="caption" tone={active ? 'inverse' : 'primary'} style={{ fontSize: 14, fontWeight: '600' }}>{label}</Text>
      </Glass>
    </Tap>
  );
}

export function CategoryChips({ value, options, onChange }: { value: Category | 'all'; options: Category[]; onChange: (c: Category | 'all') => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
      <Chip label="For you" emoji="✨" active={value === 'all'} onPress={() => onChange('all')} />
      {options.map((c) => (
        <Chip key={c} label={categoryMeta[c].label} emoji={categoryMeta[c].emoji} active={value === c} onPress={() => onChange(c)} />
      ))}
      <View style={{ width: 4 }} />
    </ScrollView>
  );
}
