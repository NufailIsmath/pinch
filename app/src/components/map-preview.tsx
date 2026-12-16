import Constants from 'expo-constants';
import { AppleMaps, GoogleMaps } from 'expo-maps';
import { Platform } from 'react-native';
import { useTheme } from '@/theme';

const androidMaps = Boolean(Constants.expoConfig?.extra?.androidMaps);

/** Apple Maps on iOS; Google Maps on Android only when a Maps key was configured. */
export const hasNativeMap = Platform.OS === 'ios' || (Platform.OS === 'android' && androidMaps);

/** Native map with the store pinned, or null where there's no map SDK (Android without a Maps key). */
export function MapPreview({ lat, lng, name }: { lat: number; lng: number; name: string }) {
  const t = useTheme();
  const camera = { coordinates: { latitude: lat, longitude: lng }, zoom: 15 };
  if (Platform.OS === 'ios') {
    return (
      <AppleMaps.View
        style={{ flex: 1 }}
        cameraPosition={camera}
        markers={[{ coordinates: camera.coordinates, title: name, tintColor: t.accent, systemImage: 'tag.fill' }]}
        uiSettings={{ compassEnabled: false, myLocationButtonEnabled: false, scaleBarEnabled: false, togglePitchEnabled: false }}
        properties={{ pointsOfInterest: { including: [] } }}
      />
    );
  }
  if (Platform.OS === 'android' && androidMaps) {
    return (
      <GoogleMaps.View
        style={{ flex: 1 }}
        cameraPosition={camera}
        markers={[{ coordinates: camera.coordinates, title: name }]}
        colorScheme={t.scheme === 'dark' ? GoogleMaps.MapColorScheme.DARK : GoogleMaps.MapColorScheme.LIGHT}
        uiSettings={{
          compassEnabled: false,
          mapToolbarEnabled: false,
          myLocationButtonEnabled: false,
          zoomControlsEnabled: false,
          scrollGesturesEnabled: false,
          zoomGesturesEnabled: false,
          rotationGesturesEnabled: false,
          tiltGesturesEnabled: false,
        }}
      />
    );
  }
  return null;
}
