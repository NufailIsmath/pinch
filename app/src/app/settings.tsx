import { tr } from '@/lib/i18n';
import * as WebBrowser from 'expo-web-browser';
import { Platform, ScrollView, Switch, View } from 'react-native';
import { AccountSection } from '@/components/account-section';
import { ProSection } from '@/components/pro-section';
import { Chip } from '@/components/chips';
import { Tap } from '@/components/pressable';
import { Segmented } from '@/components/segmented';
import { Text } from '@/components/text';
import { API_URL } from '@/lib/api';
import { cardChoices } from '@/lib/cards';
import { showPro } from '@/lib/plan';
import { CATEGORIES } from '@/lib/types';
import { useApp } from '@/store/app';
import { categoryMeta, useTheme } from '@/theme';

const RADII = ['1', '2', '5', '10', '20'] as const;

export default function Settings() {
  const t = useTheme();
  const { radiusKm, setRadius, interests, toggleInterest, expiryReminders, setExpiryReminders, location, cards, toggleCard, lang, setLang, plan } = useApp();
  return (
    <ScrollView style={{ backgroundColor: Platform.OS === 'ios' ? 'transparent' : t.background }} contentContainerStyle={{ paddingVertical: 28, gap: 28 }}>
      <Text variant="title" style={{ paddingHorizontal: 20 }}>{tr('Preferences')}</Text>

      <View style={{ gap: 10 }}>
        <View style={{ paddingHorizontal: 20 }}>
          <Text variant="headline">{tr('Language')}</Text>
          <Text variant="caption" tone="tertiary">{tr('Sinhala and Tamil voice search depend on what your phone can recognise')}</Text>
        </View>
        <Segmented
          value={lang}
          onChange={setLang}
          options={[{ value: 'en', label: 'English' }, { value: 'si', label: 'සිංහල' }, { value: 'ta', label: 'தமிழ்' }]}
        />
      </View>

      <AccountSection />

      <ProSection />

      <View style={{ gap: 10 }}>
        <View style={{ paddingHorizontal: 20 }}>
          <Text variant="headline">{tr('Search distance')}</Text>
          <Text variant="caption" tone="tertiary">{location?.city ? tr('How far Pinch looks around {city}', { city: location.city }) : tr('How far Pinch looks')}</Text>
        </View>
        <Segmented
          value={String(radiusKm) as (typeof RADII)[number]}
          onChange={(v) => setRadius(Number(v))}
          options={RADII.map((r) => ({ value: r, label: tr('{n} km', { n: r }) }))}
        />
      </View>

      <View style={{ gap: 10, paddingHorizontal: 20 }}>
        <Text variant="headline">{tr('Interests')}</Text>
        <Text variant="caption" tone="tertiary">{tr('Shapes your feed and what Pinch checks in the background')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
          {CATEGORIES.filter((c) => c !== 'other').map((c) => (
            <Chip key={c} label={tr(categoryMeta[c].label)} icon={categoryMeta[c]} active={interests.includes(c)} onPress={() => toggleInterest(c)} />
          ))}
        </View>
      </View>

      <View style={{ gap: 10, paddingHorizontal: 20 }}>
        <Text variant="headline">{tr('Your bank cards')}</Text>
        <Text variant="caption" tone="tertiary">{tr('Card-only deals you can use are shown first. Only the bank name is kept, never card numbers.')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
          {cardChoices(location?.countryCode, cards).map((c) => (
            <Chip key={c} label={c} active={cards.includes(c)} onPress={() => {
              // Choosing your cards is a Pro feature; removing one is always allowed.
              if (!cards.includes(c) && plan?.limits) showPro('cards');
              else toggleCard(c);
            }} />
          ))}
        </View>
      </View>

      <View style={{ paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text variant="headline">{tr('Expiry reminders')}</Text>
          <Text variant="caption" tone="tertiary">{tr('A reminder the day before a saved deal ends')}</Text>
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
            <Text variant="caption" tone="secondary" style={{ textTransform: 'capitalize' }}>{tr(p)}</Text>
          </Tap>
        ))}
      </View>
      {/* Which server this build talks to: for testing, not for shoppers. */}
      {__DEV__ ? <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>{API_URL}</Text> : null}
    </ScrollView>
  );
}
