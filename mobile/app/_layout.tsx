import { ClerkProvider } from '@clerk/expo';
import { FamiljenGrotesk_500Medium } from '@expo-google-fonts/familjen-grotesk/500Medium';
import { FamiljenGrotesk_700Bold } from '@expo-google-fonts/familjen-grotesk/700Bold';
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { QueryClient, QueryClientProvider, notifyManager } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Text } from '../src/components/Text';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ApiTokenBridge } from '../src/auth';
import { tokenCache } from '../src/tokenCache';
import { isApiConfigured } from '../src/api';
import i18n, { restoreLocale } from '../src/i18n';
import { WINDOW_BUTTONS } from '../src/ipad';
import { colors, spacing, type } from '../src/theme';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

// Results reach the screen at once. By default they wait for a timer, and on iOS
// even a timer of 0 ms waits for the next screen frame.
notifyManager.setScheduler(queueMicrotask);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const publishableKey = (process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '').trim();

// copy-ok-file: only a developer with a missing setting sees these.
function ConfigurationError({ detail }: { detail: string }) {
  return (
    <View style={styles.configScreen}>
      <Image source={require('../assets/bluetape-mark.png')} style={styles.mark} resizeMode="contain" />
      <Text style={styles.configTitle}>Configuration needed</Text>
      <Text style={styles.configBody}>{detail}</Text>
      <Text style={styles.configHint}>
        Copy mobile/.env.example to mobile/.env and set the values, then restart the dev server.
      </Text>
    </View>
  );
}

export default function RootLayout() {
  const [localeReady, setLocaleReady] = useState(false);
  const [fontsLoaded, fontError] = useFonts({
    FamiljenGrotesk_500Medium,
    FamiljenGrotesk_700Bold,
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
  });
  // A failed font load falls back to the system font rather than blocking the app.
  const fontsSettled = fontsLoaded || fontError !== null;

  useEffect(() => {
    // Never let a slow SecureStore read hold the native splash forever.
    const timer = setTimeout(() => setLocaleReady(true), 1200);
    void restoreLocale()
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(timer);
        setLocaleReady(true);
      });
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (fontsSettled && localeReady) void SplashScreen.hideAsync();
  }, [fontsSettled, localeReady]);

  if (!fontsSettled) return null;

  if (!publishableKey) {
    return (
      <SafeAreaProvider>
        <ConfigurationError detail="Set EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY to the same Clerk instance the web app uses." />
      </SafeAreaProvider>
    );
  }

  if (!isApiConfigured) {
    return (
      <SafeAreaProvider>
        <ConfigurationError detail="Set EXPO_PUBLIC_API_BASE_URL to the API origin, for example http://localhost:3000." />
      </SafeAreaProvider>
    );
  }

  // The locale resource must be registered before the first screen renders.
  void i18n;

  return (
    <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <View style={styles.app}>
            <ApiTokenBridge />
            <StatusBar style="dark" />
            <Stack
              screenOptions={{
                contentStyle: { backgroundColor: colors.background },
                headerShown: false,
              }}
            >
              <Stack.Screen name="(app)" />
              <Stack.Screen name="(auth)" />
              <Stack.Screen name="onboarding" />
              <Stack.Screen name="invite/[token]" />
            </Stack>
          </View>
        </SafeAreaProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, paddingTop: WINDOW_BUTTONS, backgroundColor: colors.background },
  configScreen: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.md,
  },
  mark: { width: 84, height: 84 },
  configTitle: { ...type.title },
  configBody: { ...type.body, textAlign: 'center', color: colors.textSecondary },
  configHint: { ...type.meta, textAlign: 'center' },
});
