import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { radius, useTheme } from '@/theme';
import { Glass } from './glass';
import { Icon } from './icon';
import { MicOrb } from './mic-orb';
import { Tap } from './pressable';
import { Text } from './text';

const PROMPTS = [
  '"Get me grocery deals nearby"',
  '"Cheap lunch within 1 km"',
  '"Any pizza offers tonight?"',
  '"Coffee deals on my way"',
  '"Sneakers on sale this week"',
];

/** Home-screen entry to the assistant: tap to type, mic to talk. */
export function AssistantBar() {
  const t = useTheme();
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((x) => (x + 1) % PROMPTS.length), 3200);
    return () => clearInterval(id);
  }, []);

  return (
    <View style={{ paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Tap style={{ flex: 1 }} scaleTo={0.98} onPress={() => router.push('/assistant')} accessibilityLabel="Ask Pinch for deals">
        <Glass radius={radius.pill} interactive style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, gap: 10 }}>
          <Icon ios="sparkles" android="auto_awesome" size={20} color={t.accent} />
          <View style={{ flex: 1, height: 20, justifyContent: 'center' }}>
            <Animated.View key={i} entering={FadeIn.duration(400)} exiting={FadeOut.duration(250)}>
              <Text tone="secondary" numberOfLines={1}>{PROMPTS[i]}</Text>
            </Animated.View>
          </View>
        </Glass>
      </Tap>
      <MicOrb listening={false} size={56} onPress={() => router.push({ pathname: '/assistant', params: { voice: '1' } })} />
    </View>
  );
}
