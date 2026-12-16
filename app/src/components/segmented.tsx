import { View } from 'react-native';
import { radius, useTheme } from '@/theme';
import { Tap } from './pressable';
import { Text } from './text';

/** iOS-style segmented control. */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={{ marginHorizontal: 20, padding: 3, flexDirection: 'row', backgroundColor: t.fill, borderRadius: radius.sm + 2 }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Tap key={o.value} style={{ flex: 1 }} scaleTo={0.98} onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: active }}>
            <View
              style={{
                paddingVertical: 7,
                borderRadius: radius.sm,
                alignItems: 'center',
                backgroundColor: active ? t.canvas : 'transparent',
                shadowColor: '#000',
                shadowOpacity: active ? 0.08 : 0,
                shadowRadius: 4,
                shadowOffset: { width: 0, height: 1 },
                elevation: active ? 1 : 0,
              }}>
              <Text variant="caption" tone={active ? 'primary' : 'secondary'} style={{ fontWeight: '600' }}>{o.label}</Text>
            </View>
          </Tap>
        );
      })}
    </View>
  );
}
