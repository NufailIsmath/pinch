import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';
import { radius as R, useTheme } from '@/theme';

const LIQUID = isLiquidGlassAvailable();

type Props = {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  interactive?: boolean;
  tint?: ColorValue;
  variant?: 'regular' | 'clear';
};

/**
 * Glass is for the control layer only (floating buttons, bars, composer) —
 * as in Apple's HIG. Liquid Glass on iOS 26+, frosted blur elsewhere.
 */
export function Glass({ children, style, radius = R.pill, interactive, tint, variant = 'regular' }: Props) {
  const t = useTheme();
  const shape = { borderRadius: radius, overflow: 'hidden' as const };

  if (LIQUID) {
    return (
      <GlassView glassEffectStyle={variant} isInteractive={interactive} tintColor={tint} style={[shape, style]}>
        {children}
      </GlassView>
    );
  }

  // Android/web: a solid frosted surface (real-time blur there is costly and needs extra setup).
  if (Platform.OS !== 'ios') {
    return (
      <View style={[shape, { backgroundColor: tint ?? t.glass, borderWidth: StyleSheet.hairlineWidth, borderColor: t.glassStroke }, style]}>
        {children}
      </View>
    );
  }

  return (
    <View style={[shape, style]}>
      <BlurView
        intensity={50}
        tint={t.scheme === 'dark' ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'}
        style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
      />
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: tint ?? t.glass, borderRadius: radius, borderWidth: StyleSheet.hairlineWidth, borderColor: t.glassStroke }]}
      />
      {children}
    </View>
  );
}

/** Solid content surface — the default container for content. */
export function Card({ children, style, radius = R.lg }: { children?: ReactNode; style?: StyleProp<ViewStyle>; radius?: number }) {
  const t = useTheme();
  return <View style={[{ borderRadius: radius, backgroundColor: t.surface, overflow: 'hidden' }, style]}>{children}</View>;
}

export const hasLiquidGlass = LIQUID;
