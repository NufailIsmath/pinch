import { Text as RNText, type TextProps } from 'react-native';
import { type as T, useTheme } from '@/theme';

type Variant = keyof typeof T;
type Tone = 'primary' | 'secondary' | 'tertiary' | 'accent' | 'inverse' | 'onAccent';

export function Text({ variant = 'body', tone = 'primary', style, ...rest }: TextProps & { variant?: Variant; tone?: Tone }) {
  const t = useTheme();
  const color = {
    primary: t.text,
    secondary: t.textSecondary,
    tertiary: t.textTertiary,
    accent: t.accent,
    inverse: t.canvas,
    onAccent: '#FFFFFF',
  }[tone];
  return <RNText {...rest} style={[T[variant], { color }, style]} />;
}
