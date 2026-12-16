import type { ReactNode } from 'react';
import { Platform, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme';
import { Backdrop } from './backdrop';

type Props = {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Extra space at the bottom (tab bar / floating buttons). */
  bottom?: number;
};

export function Screen({ children, refreshing, onRefresh, bottom = 110 }: Props) {
  const insets = useSafeAreaInsets();
  const t = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + (Platform.OS === 'web' ? 84 : 8), paddingBottom: insets.bottom + bottom, gap: 18 }}
        showsVerticalScrollIndicator={false}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={t.textSecondary} colors={[t.ink]} /> : undefined}
        keyboardShouldPersistTaps="handled"
        {...(Platform.OS === 'ios' ? { contentInsetAdjustmentBehavior: 'never' as const } : {})}>
        {children}
      </ScrollView>
    </View>
  );
}
