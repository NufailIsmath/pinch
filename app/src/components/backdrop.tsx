import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/theme';

/** Plain canvas. Content stays quiet so deals are what the eye lands on. */
export function Backdrop() {
  const t = useTheme();
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: t.background }]} />;
}
