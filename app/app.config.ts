import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json holds the static config; this adds what comes from the environment.
 * GOOGLE_MAPS_ANDROID_API_KEY: Google Maps SDK for Android key (iOS uses Apple Maps, no key).
 * Without it, Android shows a simple location card instead of a map.
 * EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID / EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: Google Sign-In OAuth clients.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const mapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  // Google Sign-In on iOS needs the reversed iOS client id as a URL scheme.
  const googleIosClient = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const googleScheme = googleIosClient ? `com.googleusercontent.apps.${googleIosClient.replace(/\.apps\.googleusercontent\.com$/, '')}` : null;
  return {
    ...(config as ExpoConfig),
    ios: { ...config.ios, usesAppleSignIn: true },
    plugins: [
      ...(config.plugins ?? []),
      'expo-apple-authentication',
      'expo-secure-store',
      ...(googleScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme: googleScheme }] as [string, object]] : []),
    ],
    android: {
      ...config.android,
      ...(mapsKey ? { config: { ...config.android?.config, googleMaps: { apiKey: mapsKey } } } : {}),
    },
    extra: { ...config.extra, androidMaps: Boolean(mapsKey) },
  };
};
