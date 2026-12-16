import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { radius, useTheme } from '@/theme';
import { Icon } from './icon';
import { Button } from './button';
import { Text } from './text';

export function Skeleton({ height = 76, width }: { height?: number; width?: number }) {
  const t = useTheme();
  const o = useSharedValue(0.5);
  useEffect(() => {
    o.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
  }, [o]);
  const s = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ height, width, borderRadius: radius.md, backgroundColor: t.surface }, s]} />;
}

export function EmptyState({ icon, title, body, action, onAction }: { icon: { sf: SFSymbol; md: AndroidSymbol }; title: string; body: string; action?: string; onAction?: () => void }) {
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: 40, paddingVertical: 32, alignItems: 'center', gap: 10 }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: t.surface, alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
        <Icon ios={icon.sf} android={icon.md} size={24} color={t.textSecondary} />
      </View>
      <Text variant="headline" style={{ textAlign: 'center', fontSize: 17 }}>{title}</Text>
      <Text tone="secondary" style={{ textAlign: 'center', lineHeight: 21 }}>{body}</Text>
      {action && onAction ? <Button label={action} onPress={onAction} style={{ marginTop: 8 }} /> : null}
    </View>
  );
}
