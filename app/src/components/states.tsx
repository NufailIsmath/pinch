import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { radius, useTheme } from '@/theme';
import { Glass } from './glass';
import { Tap } from './pressable';
import { Text } from './text';

export function Skeleton({ height = 96, width }: { height?: number; width?: number }) {
  const t = useTheme();
  const o = useSharedValue(0.4);
  useEffect(() => {
    o.value = withRepeat(withTiming(0.9, { duration: 800 }), -1, true);
  }, [o]);
  const s = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ height, width, borderRadius: radius.lg, backgroundColor: t.card }, s]} />;
}

export function EmptyState({ emoji, title, body, action, onAction }: { emoji: string; title: string; body: string; action?: string; onAction?: () => void }) {
  const t = useTheme();
  return (
    <Glass radius={radius.xl} style={{ marginHorizontal: 20, padding: 24, alignItems: 'center', gap: 8 }}>
      <Text style={{ fontSize: 44 }}>{emoji}</Text>
      <Text variant="headline" style={{ textAlign: 'center' }}>{title}</Text>
      <Text tone="secondary" style={{ textAlign: 'center' }}>{body}</Text>
      {action && onAction ? (
        <Tap onPress={onAction} style={{ marginTop: 8 }}>
          <View style={{ backgroundColor: t.accent, paddingHorizontal: 18, paddingVertical: 10, borderRadius: radius.pill }}>
            <Text tone="inverse" style={{ fontWeight: '700' }}>{action}</Text>
          </View>
        </Tap>
      ) : null}
    </Glass>
  );
}
