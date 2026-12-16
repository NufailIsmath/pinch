import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from './text';

export function SectionHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 20, marginTop: 12 }}>
      <View style={{ flex: 1 }}>
        <Text variant="title" style={{ fontSize: 20 }}>{title}</Text>
        {subtitle ? <Text variant="caption" tone="tertiary" style={{ marginTop: 2 }}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}
