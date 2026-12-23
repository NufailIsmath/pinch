import { router } from 'expo-router';
import { View } from 'react-native';
import { tr } from '@/lib/i18n';
import { useApp } from '@/store/app';
import { useTheme } from '@/theme';
import { Icon } from './icon';
import { Tap } from './pressable';
import { Text } from './text';

/** The "Switch area" control in screen headers. */
export function AreaButton() {
  const t = useTheme();
  const location = useApp((s) => s.location);
  const radiusKm = useApp((s) => s.radiusKm);
  const place = location.city ?? tr('Current location');
  return (
    <Tap onPress={() => router.push('/area')} scaleTo={0.97} style={{ alignSelf: 'flex-start' }} accessibilityRole="button" accessibilityLabel={`${tr('Switch area')}: ${place}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Icon ios={location.manual ? 'mappin.and.ellipse' : 'location.fill'} android={location.manual ? 'location_on' : 'near_me'} size={12} color={t.textSecondary} />
        <Text variant="caption" tone="secondary">{place} · {tr('{n} km', { n: radiusKm })}</Text>
        <Icon ios="chevron.down" android="expand_more" size={11} color={t.textSecondary} />
      </View>
    </Tap>
  );
}
