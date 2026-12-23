import { tr } from '@/lib/i18n';
import * as Location from 'expo-location';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Backdrop } from '@/components/backdrop';
import { Button } from '@/components/button';
import { Chip } from '@/components/chips';
import { Icon } from '@/components/icon';
import { Segmented } from '@/components/segmented';
import { Text } from '@/components/text';
import { CATEGORIES, type Category } from '@/lib/types';
import { useApp } from '@/store/app';
import { categoryMeta, useTheme } from '@/theme';

const FEATURES: { icon: { sf: SFSymbol; md: AndroidSymbol }; title: string; body: string }[] = [
  { icon: { sf: 'sparkle.magnifyingglass', md: 'travel_explore' }, title: 'Deals come to you', body: 'Pinch checks stores, flyers and social posts nearby, all the time.' },
  { icon: { sf: 'mic', md: 'mic_none' }, title: 'Just ask', body: '“Grocery deals near me.” Say it or type it.' },
  { icon: { sf: 'bell', md: 'notifications_none' }, title: 'Watch what you love', body: 'Get notified when a store, brand or product goes on offer.' },
];

export default function Onboarding() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const complete = useApp((s) => s.completeOnboarding);
  const [step, setStep] = useState(0);
  const lang = useApp((s) => s.lang);
  const setLang = useApp((s) => s.setLang);
  const [picked, setPicked] = useState<Category[]>(['restaurants', 'groceries', 'cafes']);

  const finish = async () => {
    await Location.requestForegroundPermissionsAsync().catch(() => null);
    complete(picked);
  };

  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 56, paddingBottom: insets.bottom + 24, paddingHorizontal: 24, gap: 36 }}>
        <Animated.View entering={FadeInDown.duration(500)} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
            <Text variant="hero" style={{ fontSize: 40 }}>pinch</Text>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: t.accent, marginTop: 14 }} />
          </View>
          <Text variant="title" tone="secondary" style={{ fontWeight: '500' }}>{tr('Every deal around you.')}{'\n'}{tr('No searching.')}</Text>
        </Animated.View>

        {step === 0 ? (
          <View style={{ marginHorizontal: -20, marginVertical: -12 }}>
            <Segmented value={lang} onChange={setLang} options={[{ value: 'en', label: 'English' }, { value: 'si', label: 'සිංහල' }, { value: 'ta', label: 'தமிழ்' }]} />
          </View>
        ) : null}

        {step === 0 ? (
          <View style={{ gap: 28 }}>
            {FEATURES.map((f, i) => (
              <Animated.View key={f.title} entering={FadeIn.delay(200 + i * 120)} style={{ flexDirection: 'row', gap: 16 }}>
                <Icon ios={f.icon.sf} android={f.icon.md} size={24} color={t.text} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="headline">{tr(f.title)}</Text>
                  <Text tone="secondary" style={{ lineHeight: 21 }}>{tr(f.body)}</Text>
                </View>
              </Animated.View>
            ))}
          </View>
        ) : (
          <Animated.View entering={FadeIn} style={{ gap: 14 }}>
            <Text variant="title">{tr('What do you shop for?')}</Text>
            <Text tone="secondary">{tr('Pick a few. You can change these later.')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
              {CATEGORIES.filter((c) => c !== 'other').map((c) => (
                <Chip
                  key={c}
                  label={tr(categoryMeta[c].label)}
                  icon={categoryMeta[c]}
                  active={picked.includes(c)}
                  onPress={() => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]))}
                />
              ))}
            </View>
          </Animated.View>
        )}

        <View style={{ flex: 1 }} />
        <View style={{ gap: 12 }}>
          <Button block label={tr(step === 0 ? 'Continue' : 'Start finding deals')} disabled={step === 1 && !picked.length} onPress={() => (step === 0 ? setStep(1) : void finish())} />
          {step === 1 ? <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>{tr('Next, allow location so Pinch can look around you.')}</Text> : null}
        </View>
      </ScrollView>
    </View>
  );
}
