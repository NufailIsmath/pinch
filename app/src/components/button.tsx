import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, useTheme } from '@/theme';
import { Icon } from './icon';
import { Tap } from './pressable';
import { Text } from './text';

type Props = {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary';
  icon?: { sf: SFSymbol; md: AndroidSymbol };
  disabled?: boolean;
  block?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Primary = solid ink. Secondary = neutral fill. Accent is never used for buttons. */
export function Button({ label, onPress, kind = 'primary', icon, disabled, block, style }: Props) {
  const t = useTheme();
  const primary = kind === 'primary';
  return (
    <Tap onPress={onPress} disabled={disabled} style={[block ? { alignSelf: 'stretch' } : { alignSelf: 'center' }, style]} accessibilityRole="button" accessibilityLabel={label}>
      <View
        style={{
          height: 50,
          paddingHorizontal: 22,
          borderRadius: radius.pill,
          backgroundColor: primary ? t.ink : t.fill,
          opacity: disabled ? 0.35 : 1,
          flexDirection: 'row',
          gap: 8,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {icon ? <Icon ios={icon.sf} android={icon.md} size={17} color={primary ? t.canvas : t.text} /> : null}
        <Text variant="headline" tone={primary ? 'inverse' : 'primary'}>{label}</Text>
      </View>
    </Tap>
  );
}
