import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useServerSync } from '@/hooks/use-sync';
import { useApp } from '@/store/app';

SplashScreen.preventAutoHideAsync();

function useHydrated() {
  const [ready, setReady] = useState(useApp.persist.hasHydrated());
  useEffect(() => {
    const unsub = useApp.persist.onFinishHydration(() => setReady(true));
    setReady(useApp.persist.hasHydrated());
    return unsub;
  }, []);
  return ready;
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const hydrated = useHydrated();
  const onboarded = useApp((s) => s.onboarded);
  const lang = useApp((s) => s.lang);
  useServerSync();

  useEffect(() => {
    if (hydrated) void SplashScreen.hideAsync();
  }, [hydrated]);

  if (!hydrated) return null;

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = { ...base, colors: { ...base.colors, background: 'transparent', primary: '#FF5A1F' } };
  const sheet = {
    presentation: 'formSheet' as const,
    headerShown: false,
    sheetGrabberVisible: true,
    sheetCornerRadius: 34,
    contentStyle: { backgroundColor: 'transparent' },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={theme}>
        <StatusBar style="auto" />
        {/* Remounting on a language change redraws every screen's words. */}
        <Stack key={lang} screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={onboarded}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="assistant" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
            <Stack.Screen name="settings" options={{ ...sheet, sheetAllowedDetents: [0.75, 1] }} />
            <Stack.Screen name="watch-add" options={{ ...sheet, sheetAllowedDetents: 'fitToContents' }} />
            <Stack.Screen name="offer/[id]" options={{ presentation: 'card' }} />
          </Stack.Protected>
          <Stack.Protected guard={!onboarded}>
            <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
          </Stack.Protected>
        </Stack>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
