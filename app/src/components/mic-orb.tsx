import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Icon } from './icon';
import { Tap } from './pressable';

function Ring({ active, delay, size }: { active: boolean; delay: number; size: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    if (active) {
      p.value = 0;
      const id = setTimeout(() => {
        p.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1, false);
      }, delay);
      return () => clearTimeout(id);
    }
    cancelAnimation(p);
    p.value = withTiming(0);
  }, [active, delay, p]);
  const style = useAnimatedStyle(() => ({ opacity: (1 - p.value) * 0.55, transform: [{ scale: 1 + p.value * 0.9 }] }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: size / 2, backgroundColor: '#FF3D71' }, style]} />;
}

/** The big tap-to-talk button. Pulses while listening. */
export function MicOrb({ listening, onPress, size = 64 }: { listening: boolean; onPress: () => void; size?: number }) {
  return (
    <Tap onPress={onPress} haptic={false} scaleTo={0.9} accessibilityLabel={listening ? 'Stop listening' : 'Talk to Pinch'} accessibilityRole="button">
      <View style={{ width: size, height: size }}>
        <Ring active={listening} delay={0} size={size} />
        <Ring active={listening} delay={700} size={size} />
        <LinearGradient
          colors={listening ? ['#FF3D71', '#FF8A5B'] : ['#FF3D71', '#7C5CFF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', shadowColor: '#FF3D71', shadowOpacity: 0.45, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}>
          <Icon ios={listening ? 'waveform' : 'mic.fill'} android={listening ? 'graphic_eq' : 'mic'} size={size * 0.42} color="#fff" />
        </LinearGradient>
      </View>
    </Tap>
  );
}
