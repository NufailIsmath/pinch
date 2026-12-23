import * as WebBrowser from 'expo-web-browser';
import { Platform, ScrollView, Switch, View } from 'react-native';
import { AccountSection } from '@/components/account-section';
import { Chip } from '@/components/chips';
import { Tap } from '@/components/pressable';
import { Segmented } from '@/components/segmented';
import { Text } from '@/components/text';
import { API_URL } from '@/lib/api';
import { cardChoices } from '@/lib/cards';
import { CATEGORIES } from '@/lib/types';
import { useApp } from '@/store/app';
import { categoryMeta, useTheme } from '@/theme';

const RADII = ['1', '2', '5', '10', '20'] as const;

export default function Settings() {
  const t = useTheme();
  const { radiusKm, setRadius, interests, toggleInterest, expiryReminders, setExpiryReminders, location, cards, toggleCard, voiceLang, setVoiceLang } = useApp();
  return (
    <ScrollView style={{ backgroundColor: Platform.OS === 'ios' ? 'transparent' : t.background }} contentContainerStyle={{ paddingVertical: 28, gap: 28 }}>
      <Text variant="title" style={{ paddingHorizontal: 20 }}>Preferences</Text>

      <AccountSection />

      <View style={{ gap: 10 }}>
        <View style={{ paddingHorizontal: 20 }}>
          <Text variant="headline">Search distance</Text>
          <Text variant="caption" tone="tertiary">How far Pinch looks{location?.city ? ` around ${location.city}` : ''}</Text>
        </View>
        <Segmented
          value={String(radiusKm) as (typeof RADII)[number]}
          onChange={(v) => setRadius(Number(v))}
          options={RADII.map((r) => ({ value: r, label: `${r} km` }))}
        />
      </View>

      <View style={{ gap: 10, paddingHorizontal: 20 }}>
        <Text variant="headline">Interests</Text>
        <Text variant="caption" tone="tertiary">Shapes your feed and what Pinch checks in the background</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
          {CATEGORIES.filter((c) => c !== 'other').map((c) => (
            <Chip key={c} label={categoryMeta[c].label} icon={categoryMeta[c]} active={interests.includes(c)} onPress={() => toggleInterest(c)} />
          ))}
        </View>
      </View>

      <View style={{ gap: 10, paddingHorizontal: 20 }}>
        <Text variant="headline">Your bank cards</Text>
        <Text variant="caption" tone="tertiary">Card-only deals you can use are shown first. Only the bank name is kept, never card numbers.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
          {cardChoices(location?.countryCode, cards).map((c) => (
            <Chip key={c} label={c} active={cards.includes(c)} onPress={() => toggleCard(c)} />
          ))}
        </View>
      </View>

      <View style={{ gap: 10 }}>
        <View style={{ paddingHorizontal: 20 }}>
          <Text variant="headline">Voice search language</Text>
          <Text variant="caption" tone="tertiary">Sinhala and Tamil depend on what your phone can recognise</Text>
        </View>
        <Segmented
          value={voiceLang}
          onChange={setVoiceLang}
          options={[{ value: 'en', label: 'English' }, { value: 'si', label: 'සිංහල' }, { value: 'ta', label: 'தமிழ்' }]}
        />
      </View>

      <View style={{ paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text variant="headline">Expiry reminders</Text>
          <Text variant="caption" tone="tertiary">A reminder the day before a saved deal ends</Text>
        </View>
        <Switch
          value={expiryReminders}
          onValueChange={setExpiryReminders}
          trackColor={{ true: t.ink, false: t.fill }}
          // iOS draws its own white thumb; elsewhere the default is a teal that isn't in our palette.
          thumbColor={Platform.OS === 'ios' ? undefined : expiryReminders ? t.canvas : '#FFFFFF'}
        />
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 20 }}>
        {(['privacy', 'terms', 'support'] as const).map((p) => (
          <Tap key={p} onPress={() => void WebBrowser.openBrowserAsync(`${API_URL}/${p}`)} accessibilityRole="link">
            <Text variant="caption" tone="secondary" style={{ textTransform: 'capitalize' }}>{p}</Text>
          </Tap>
        ))}
      </View>
      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>{API_URL}</Text>
    </ScrollView>
  );
}
