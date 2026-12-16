import { Platform, ScrollView, Switch, View } from 'react-native';
import { Chip } from '@/components/chips';
import { Glass } from '@/components/glass';
import { Tap } from '@/components/pressable';
import { Text } from '@/components/text';
import { API_URL } from '@/lib/api';
import { CATEGORIES } from '@/lib/types';
import { useApp } from '@/store/app';
import { categoryMeta, radius, useTheme } from '@/theme';

const RADII = [1, 2, 5, 10, 20];

export default function Settings() {
  const t = useTheme();
  const { radiusKm, setRadius, interests, toggleInterest, expiryReminders, setExpiryReminders, location } = useApp();
  return (
    <ScrollView style={{ backgroundColor: Platform.OS === 'android' ? t.background : 'transparent' }} contentContainerStyle={{ padding: 20, paddingTop: 28, gap: 22 }}>
      <Text variant="title">Your Pinch</Text>

      <View style={{ gap: 10 }}>
        <Text variant="headline">Search radius</Text>
        <Text variant="caption" tone="secondary">How far Pinch hunts{location?.city ? ` around ${location.city}` : ''}.</Text>
        <Glass radius={radius.pill} style={{ flexDirection: 'row', padding: 4 }}>
          {RADII.map((r) => (
            <Tap key={r} style={{ flex: 1 }} onPress={() => setRadius(r)} accessibilityLabel={`${r} kilometres`}>
              <View style={{ paddingVertical: 10, borderRadius: radius.pill, alignItems: 'center', backgroundColor: radiusKm === r ? t.accent : 'transparent' }}>
                <Text variant="caption" tone={radiusKm === r ? 'inverse' : 'primary'} style={{ fontWeight: '700', fontSize: 14 }}>{r} km</Text>
              </View>
            </Tap>
          ))}
        </Glass>
      </View>

      <View style={{ gap: 10 }}>
        <Text variant="headline">What do you love saving on?</Text>
        <Text variant="caption" tone="secondary">Shapes your feed and what Pinch scans in the background.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CATEGORIES.filter((c) => c !== 'other').map((c) => (
            <Chip key={c} label={categoryMeta[c].label} emoji={categoryMeta[c].emoji} active={interests.includes(c)} onPress={() => toggleInterest(c)} />
          ))}
        </View>
      </View>

      <Glass radius={radius.lg} style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text variant="headline">Expiry reminders</Text>
          <Text variant="caption" tone="secondary">A nudge the day before a saved deal ends</Text>
        </View>
        <Switch value={expiryReminders} onValueChange={setExpiryReminders} trackColor={{ true: t.accent }} />
      </Glass>

      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>Connected to {API_URL}</Text>
    </ScrollView>
  );
}
