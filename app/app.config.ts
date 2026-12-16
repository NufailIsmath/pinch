import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json holds the static config; this adds what comes from the environment.
 * GOOGLE_MAPS_ANDROID_API_KEY: Google Maps SDK for Android key (iOS uses Apple Maps, no key).
 * Without it, Android shows a simple location card instead of a map.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const mapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  return {
    ...(config as ExpoConfig),
    android: {
      ...config.android,
      ...(mapsKey ? { config: { ...config.android?.config, googleMaps: { apiKey: mapsKey } } } : {}),
    },
    extra: { ...config.extra, androidMaps: Boolean(mapsKey) },
  };
};
