import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/store/app';
import { currencyForCountry, deviceRegion } from '@/lib/currency';
import type { Geo } from '@/lib/types';

type Status = 'idle' | 'locating' | 'denied' | 'error';

/** Where the phone is, with city name and local currency. */
async function currentGeo(fallbackCountry?: string): Promise<Geo> {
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
      geo.timezone = place.timezone ?? undefined;
    }
  } catch {
    // no city name; coordinates are enough
  }
  geo.timezone ??= Intl.DateTimeFormat().resolvedOptions().timeZone;
  // Currency follows where you are, not the phone's language settings.
  geo.countryCode ??= fallbackCountry ?? deviceRegion() ?? undefined;
  geo.currency = currencyForCountry(geo.countryCode) ?? undefined;
  return geo;
}

/**
 * The area being browsed. It starts as a launch area, so nothing needs permission.
 * Location is asked for only when the shopper calls `locateMe` (a tap on "Near me").
 */
export function useLocation() {
  const location = useApp((s) => s.location);
  const setLocation = useApp((s) => s.setLocation);
  const [status, setStatus] = useState<Status>('idle');

  const locateMe = useCallback(async (): Promise<boolean> => {
    setStatus('locating');
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setStatus('denied');
        return false;
      }
      setLocation(await currentGeo(useApp.getState().location.countryCode));
      setStatus('idle');
      return true;
    } catch {
      setStatus('error');
      return false;
    }
  }, [setLocation]);

  // Someone who already chose "near me" is followed as they move, without prompting.
  useEffect(() => {
    if (useApp.getState().location.manual) return;
    void (async () => {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.granted) setLocation(await currentGeo(useApp.getState().location.countryCode));
    })().catch(() => {});
  }, [setLocation]);

  return { location, status, locateMe };
}
