import { tr } from '@/lib/i18n';
import { ScrollView, View } from 'react-native';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import type { Category } from '@/lib/types';
import { categoryMeta, radius, useTheme } from '@/theme';
import { Icon } from './icon';
import { Tap } from './pressable';
import { Text } from './text';

/** Filter pill: neutral fill, inverts to ink when selected. */
export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress: () => void; icon?: { sf: SFSymbol; md: AndroidSymbol } }) {
  const t = useTheme();
  return (
    <Tap onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }}>
      <View style={{ backgroundColor: active ? t.ink : t.fill, borderRadius: radius.pill, paddingHorizontal: 14, height: 36, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        {icon ? <Icon ios={icon.sf} android={icon.md} size={15} color={active ? t.canvas : t.text} /> : null}
        <Text variant="caption" tone={active ? 'inverse' : 'primary'} style={{ fontSize: 14, fontWeight: '600' }}>{label}</Text>
      </View>
    </Tap>
  );
}

export function CategoryChips({ value, options, onChange }: { value: Category | 'all'; options: Category[]; onChange: (c: Category | 'all') => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
      <Chip label={tr('For you')} active={value === 'all'} onPress={() => onChange('all')} />
      {options.map((c) => (
        <Chip key={c} label={tr(categoryMeta[c].label)} icon={categoryMeta[c]} active={value === c} onPress={() => onChange(c)} />
      ))}
    </ScrollView>
  );
}
