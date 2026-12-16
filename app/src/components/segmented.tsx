import { View } from 'react-native';
import { radius, useTheme } from '@/theme';
import { Glass } from './glass';
import { Tap } from './pressable';
import { Text } from './text';

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <Glass radius={radius.pill} style={{ marginHorizontal: 20, padding: 4, flexDirection: 'row' }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Tap key={o.value} style={{ flex: 1 }} onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: active }}>
            <View style={{ paddingVertical: 9, borderRadius: radius.pill, alignItems: 'center', backgroundColor: active ? t.accent : 'transparent' }}>
              <Text variant="caption" tone={active ? 'inverse' : 'secondary'} style={{ fontSize: 13, fontWeight: '700' }}>{o.label}</Text>
            </View>
          </Tap>
        );
      })}
    </Glass>
  );
}
