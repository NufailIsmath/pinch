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
  /** Responds to touch with the native liquid glass shimmer (iOS 26+). */
  interactive?: boolean;
  tint?: ColorValue;
  variant?: 'regular' | 'clear';
  intensity?: number;
};

/**
 * Liquid Glass on iOS 26+, frosted blur everywhere else.
 * One component so every surface in the app looks consistent.
 */
export function Glass({ children, style, radius = R.lg, interactive, tint, variant = 'regular', intensity = 40 }: Props) {
  const t = useTheme();
  const shape = { borderRadius: radius, overflow: 'hidden' as const };

  if (LIQUID) {
    return (
      <GlassView glassEffectStyle={variant} isInteractive={interactive} tintColor={tint} style={[shape, style]}>
        {children}
      </GlassView>
    );
  }

  return (
    <View style={[shape, style]}>
      <BlurView
        intensity={Platform.OS === 'android' ? intensity * 0.9 : intensity}
        tint={t.scheme === 'dark' ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'}
        blurMethod="dimezisBlurViewSdk31Plus"
        style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
      />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: tint ?? t.card, borderRadius: radius, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: t.stroke },
        ]}
      />
      {children}
    </View>
  );
}

export const hasLiquidGlass = LIQUID;
