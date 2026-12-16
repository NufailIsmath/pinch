import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/store/app';
import { currencyForCountry, deviceRegion } from '@/lib/currency';
import type { Geo } from '@/lib/types';

type Status = 'idle' | 'locating' | 'ready' | 'denied' | 'error';

/** Current location (with city name), cached between launches for an instant start. */
export function useLocation() {
  const location = useApp((s) => s.location);
  const setLocation = useApp((s) => s.setLocation);
  const [status, setStatus] = useState<Status>(location ? 'ready' : 'idle');

  const locate = useCallback(async () => {
    setStatus((s) => (s === 'ready' ? s : 'locating'));
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setStatus('denied');
        return;
      }
      const pos =
        (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 })) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const geo: Geo = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      try {
        const [place] = await Location.reverseGeocodeAsync({ latitude: geo.lat, longitude: geo.lng });
        if (place) {
          geo.city = place.city ?? place.subregion ?? place.district ?? undefined;
          geo.region = place.region ?? undefined;
          geo.country = place.country ?? undefined;
          geo.countryCode = place.isoCountryCode?.toUpperCase() ?? undefined;
          geo.timezone = place.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
        }
      } catch {
        geo.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      }
      // Currency follows where you are, not the phone's language settings.
      geo.countryCode ??= location?.countryCode ?? deviceRegion() ?? undefined;
      geo.currency = currencyForCountry(geo.countryCode) ?? undefined;
      setLocation(geo);
      setStatus('ready');
    } catch {
      setStatus(location ? 'ready' : 'error');
    }
  }, [location, setLocation]);

  useEffect(() => {
    void locate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { location, status, locate };
}
