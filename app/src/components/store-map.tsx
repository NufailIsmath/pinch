import { tr } from '@/lib/i18n';
import { View } from 'react-native';
import { hasNativeMap, MapPreview } from '@/components/map-preview';
import { Icon } from '@/components/icon';
import { Tap } from '@/components/pressable';
import { Text } from '@/components/text';
import { radius, useTheme } from '@/theme';

type Props = {
  lat: number;
  lng: number;
  name: string;
  address: string | null;
  distanceLabel: string | null;
  onPress: () => void;
};

/**
 * A quiet map preview with the store pinned. It's a picture, not a widget:
 * tapping anywhere opens directions in the user's maps app.
 */
export function StoreMap({ lat, lng, name, address, distanceLabel, onPress }: Props) {
  const t = useTheme();
  const height = 168;

  return (
    <Tap onPress={onPress} scaleTo={0.98} accessibilityRole="button" accessibilityLabel={tr('Directions to {name}', { name })}>
      <View style={{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.surface }}>
        {hasNativeMap ? (
          <View style={{ height }} pointerEvents="none">
            <MapPreview lat={lat} lng={lng} name={name} />
          </View>
        ) : (
          // No map SDK here (web, or Android without a Maps key): a calm placeholder with the pin.
          <View style={{ height, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Icon ios="mappin" android="location_on" size={22} color="#FFFFFF" weight="semibold" />
            </View>
            <Text variant="caption" tone="tertiary">{lat.toFixed(4)}, {lng.toFixed(4)}</Text>
          </View>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderTopWidth: 0.5, borderTopColor: t.hairline }}>
          <View style={{ flex: 1 }}>
            <Text variant="headline" numberOfLines={1}>{name}</Text>
            {address ? <Text variant="caption" tone="secondary" numberOfLines={1}>{address}</Text> : null}
          </View>
          {distanceLabel ? <Text variant="caption" tone="secondary">{distanceLabel}</Text> : null}
          <Icon ios="arrow.triangle.turn.up.right.circle.fill" android="directions" size={24} color={t.ink} />
        </View>
      </View>
    </Tap>
  );
}
