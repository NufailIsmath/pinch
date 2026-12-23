import { tr } from '@/lib/i18n';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTheme } from '@/theme';
import { Icon } from './icon';
import { Tap } from './pressable';

/** Tap-to-talk. Solid ink at rest; turns accent and breathes while listening. */
export function MicOrb({ listening, onPress, size = 52 }: { listening: boolean; onPress: () => void; size?: number }) {
  const t = useTheme();
  const p = useSharedValue(0);
  useEffect(() => {
    if (listening) p.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.out(Easing.quad) }), -1, false);
    else {
      cancelAnimation(p);
      p.value = withTiming(0, { duration: 150 });
    }
  }, [listening, p]);
  const ring = useAnimatedStyle(() => ({ opacity: (1 - p.value) * 0.35, transform: [{ scale: 1 + p.value * 0.6 }] }));

  return (
    <Tap onPress={onPress} haptic={false} scaleTo={0.9} accessibilityLabel={tr(listening ? 'Stop listening' : 'Talk to Pinch')} accessibilityRole="button">
      <View style={{ width: size, height: size }}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: size / 2, backgroundColor: t.accent }, ring]} />
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: listening ? t.accent : t.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Icon ios={listening ? 'waveform' : 'mic.fill'} android={listening ? 'graphic_eq' : 'mic'} size={size * 0.4} color={listening ? '#FFFFFF' : t.canvas} />
        </View>
      </View>
    </Tap>
  );
}
