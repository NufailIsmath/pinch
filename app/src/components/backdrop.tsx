import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTheme } from '@/theme';

function Blob({ color, size, x, y, delay }: { color: string; size: number; x: number; y: number; delay: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withRepeat(withTiming(1, { duration: 9000 + delay, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [p, delay]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: (p.value - 0.5) * 60 }, { translateY: (0.5 - p.value) * 50 }, { scale: 0.9 + p.value * 0.2 }],
  }));
  return (
    <Animated.View
      style={[
        { position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity: 0.75 },
        style,
      ]}
    />
  );
}

/** Soft, slowly drifting colour field — gives the glass something beautiful to refract. */
export function Backdrop() {
  const t = useTheme();
  const { width, height } = useWindowDimensions();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: t.background }]} />
      <Blob color={t.blobs[0]} size={width * 0.9} x={width * 0.1} y={height * 0.08} delay={0} />
      <Blob color={t.blobs[1]} size={width * 0.8} x={width * 0.95} y={height * 0.3} delay={1500} />
      <Blob color={t.blobs[2]} size={width * 0.75} x={width * 0.15} y={height * 0.65} delay={3000} />
      <Blob color={t.blobs[3]} size={width * 0.6} x={width * 0.85} y={height * 0.9} delay={4500} />
      <LinearGradient
        colors={t.scheme === 'dark' ? ['rgba(11,10,20,0.35)', 'rgba(11,10,20,0.75)'] : ['rgba(244,241,255,0.25)', 'rgba(244,241,255,0.6)']}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}
