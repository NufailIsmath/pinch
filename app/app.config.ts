import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withAndroidManifest } from 'expo/config-plugins';

/**
 * app.json holds the static config; this adds what comes from the environment.
 * GOOGLE_MAPS_ANDROID_API_KEY: Google Maps SDK for Android key (iOS uses Apple Maps, no key).
 * Without it, Android shows a simple location card instead of a map.
 * EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID / EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: Google Sign-In OAuth clients.
 */

/** A store build without a real server would open to errors everywhere, so stop it here. */
function requireServer() {
  const profile = process.env.EAS_BUILD_PROFILE;
  if (profile !== 'preview' && profile !== 'production') return;
  const url = process.env.EXPO_PUBLIC_API_URL ?? '';
  if (!url.startsWith('https://') || url.includes('example.com')) {
    throw new Error(`Set EXPO_PUBLIC_API_URL to your HTTPS server for the "${profile}" build (eas env:create).`);
  }
}

/** RevenueCat: with Expo's default "singleTask", a purchase is lost if bank verification leaves the app. */
const withSingleTop = (config: ExpoConfig) =>
  withAndroidManifest(config, (c) => {
    const main = c.modResults.manifest.application?.[0]?.activity?.find((a) => a.$['android:name'] === '.MainActivity');
    if (main) main.$['android:launchMode'] = 'singleTop';
    return c;
  });

export default ({ config }: ConfigContext): ExpoConfig => {
  requireServer();
  const mapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  // Google Sign-In on iOS needs the reversed iOS client id as a URL scheme.
  const googleIosClient = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const googleScheme = googleIosClient ? `com.googleusercontent.apps.${googleIosClient.replace(/\.apps\.googleusercontent\.com$/, '')}` : null;
  return withSingleTop({
    ...(config as ExpoConfig),
    // Only the system's standard HTTPS encryption, so no export paperwork.
    ios: { ...config.ios, usesAppleSignIn: true, config: { ...config.ios?.config, usesNonExemptEncryption: false } },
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
  });
};
