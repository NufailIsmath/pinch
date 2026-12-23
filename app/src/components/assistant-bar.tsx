import { tr } from '@/lib/i18n';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useTheme } from '@/theme';
import { Glass } from './glass';
import { Icon } from './icon';
import { MicOrb } from './mic-orb';
import { Tap } from './pressable';
import { Text } from './text';

const PROMPTS = ['Grocery deals nearby', 'Cheap lunch within 1 km', 'Pizza offers tonight', 'Coffee on my way', 'Sneakers on sale'];

/** Home entry to the assistant: tap to type, mic to talk. */
export function AssistantBar() {
  const t = useTheme();
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((x) => (x + 1) % PROMPTS.length), 3200);
    return () => clearInterval(id);
  }, []);

  return (
    <View style={{ paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Tap style={{ flex: 1 }} scaleTo={0.98} onPress={() => router.push('/assistant')} accessibilityLabel={tr('Ask Pinch for deals')}>
        <View style={{ height: 52, borderRadius: 26, backgroundColor: t.fill, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 }}>
          <Icon ios="magnifyingglass" android="search" size={18} color={t.textSecondary} />
          <View style={{ flex: 1, height: 20, justifyContent: 'center' }}>
            <Animated.View key={i} entering={FadeIn.duration(350)} exiting={FadeOut.duration(200)}>
              <Text tone="tertiary" numberOfLines={1}>{tr(PROMPTS[i])}</Text>
            </Animated.View>
          </View>
        </View>
      </Tap>
      <MicOrb listening={false} onPress={() => router.push({ pathname: '/assistant', params: { voice: '1' } })} />
    </View>
  );
}

