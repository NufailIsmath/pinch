import { router } from 'expo-router';
import { Linking, Platform, ScrollView, View } from 'react-native';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { Tap } from '@/components/pressable';
import { Text } from '@/components/text';
import { useLocation } from '@/hooks/use-location';
import { AREAS } from '@/lib/areas';
import { tr } from '@/lib/i18n';
import { useApp } from '@/store/app';
import { useTheme } from '@/theme';

export default function Area() {
  const t = useTheme();
  const { location, status, locateMe } = useLocation();
  const setLocation = useApp((s) => s.setLocation);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <ScrollView style={{ backgroundColor: Platform.OS === 'ios' ? 'transparent' : t.background }} contentContainerStyle={{ padding: 20, paddingTop: 28, gap: 16 }}>
      <Text variant="title">{tr('Switch area')}</Text>
      <Button
        block
        icon={{ sf: 'location.fill', md: 'near_me' }}
        label={tr(status === 'locating' ? 'Locating…' : 'Use my current location')}
        onPress={() => void locateMe().then((ok) => ok && back())}
      />
      {status === 'denied' ? (
        <View style={{ gap: 6 }}>
          <Text variant="caption" tone="secondary">{tr('Location is off for Pinch. Pick an area below, or allow location in your phone settings.')}</Text>
          {Platform.OS !== 'web' ? (
            <Tap onPress={() => void Linking.openSettings()} accessibilityRole="link">
              <Text variant="caption" tone="accent">{tr('Open settings')}</Text>
            </Tap>
          ) : null}
        </View>
      ) : null}
      {status === 'error' ? <Text variant="caption" tone="accent">{tr("Couldn't find your location. Pick an area below.")}</Text> : null}

      <View>
        {AREAS.map((a) => {
          const active = location.manual && location.city === a.city;
          return (
            <Tap
              key={a.city}
              scaleTo={0.99}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                setLocation(a);
                back();
              }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 0.5, borderBottomColor: t.hairline }}>
                <Text style={{ flex: 1, fontWeight: active ? '700' : '400' }}>{a.city}</Text>
                {active ? <Icon ios="checkmark" android="check" size={16} color={t.accent} /> : null}
              </View>
            </Tap>
          );
        })}
      </View>
    </ScrollView>
  );
}
