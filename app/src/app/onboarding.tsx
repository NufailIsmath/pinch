import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Backdrop } from '@/components/backdrop';
import { Chip } from '@/components/chips';
import { Glass } from '@/components/glass';
import { Tap } from '@/components/pressable';
import { Text } from '@/components/text';
import { CATEGORIES, type Category } from '@/lib/types';
import { useApp } from '@/store/app';
import { categoryMeta, radius } from '@/theme';

const FEATURES = [
  { emoji: '🤖', title: 'Deals find you', body: 'Pinch scans stores, flyers and social media automatically — no searching.' },
  { emoji: '🎙️', title: 'Just say it', body: '"Get me grocery offers nearby" — by voice or text.' },
  { emoji: '🔔', title: 'Watch & get pinged', body: 'Follow stores, brands or products and get alerted when deals drop.' },
];

export default function Onboarding() {
  const insets = useSafeAreaInsets();
  const complete = useApp((s) => s.completeOnboarding);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<Category[]>(['restaurants', 'groceries', 'cafes']);

  const finish = async () => {
    await Location.requestForegroundPermissionsAsync().catch(() => null);
    complete(picked);
  };

  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24, paddingHorizontal: 24, gap: 24 }}>
        <Animated.View entering={FadeInDown.springify()} style={{ gap: 10 }}>
          <LinearGradient colors={['#FF3D71', '#7C5CFF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 72, height: 72, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 38 }}>🤏</Text>
          </LinearGradient>
          <Text variant="hero" style={{ fontSize: 44 }}>Pinch</Text>
          <Text variant="headline" tone="secondary">Every deal around you. Zero searching.</Text>
        </Animated.View>

        {step === 0 ? (
          <View style={{ gap: 12 }}>
            {FEATURES.map((f, i) => (
              <Animated.View key={f.title} entering={FadeInUp.delay(150 + i * 120).springify()}>
                <Glass radius={radius.lg} style={{ padding: 16, flexDirection: 'row', gap: 14, alignItems: 'center' }}>
                  <Text style={{ fontSize: 32 }}>{f.emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <Text variant="headline">{f.title}</Text>
                    <Text tone="secondary">{f.body}</Text>
                  </View>
                </Glass>
              </Animated.View>
            ))}
          </View>
        ) : (
          <Animated.View entering={FadeInUp.springify()} style={{ gap: 12 }}>
            <Text variant="title">What do you want deals on?</Text>
            <Text tone="secondary">Pick a few — you can change this anytime.</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {CATEGORIES.filter((c) => c !== 'other').map((c) => (
                <Chip
                  key={c}
                  label={categoryMeta[c].label}
                  emoji={categoryMeta[c].emoji}
                  active={picked.includes(c)}
                  onPress={() => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]))}
                />
              ))}
            </View>
          </Animated.View>
        )}

        <View style={{ flex: 1 }} />
        <Tap onPress={() => (step === 0 ? setStep(1) : void finish())} disabled={step === 1 && !picked.length}>
          <LinearGradient colors={['#FF3D71', '#FF6B9A']} style={{ borderRadius: radius.pill, paddingVertical: 17, alignItems: 'center', opacity: step === 1 && !picked.length ? 0.5 : 1 }}>
            <Text variant="headline" tone="inverse">{step === 0 ? 'Get started' : 'Start finding deals'}</Text>
          </LinearGradient>
        </Tap>
        {step === 1 ? (
          <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
            Next, allow location so Pinch can hunt around you.
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}
