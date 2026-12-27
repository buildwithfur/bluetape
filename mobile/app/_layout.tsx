import { ClerkProvider } from '@clerk/expo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ApiTokenBridge } from '../src/auth';
import { tokenCache } from '../src/tokenCache';
import { isApiConfigured } from '../src/api';
import i18n, { restoreLocale } from '../src/i18n';
import { colors, spacing, type } from '../src/theme';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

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
  useEffect(() => {
    // Never let a slow SecureStore read hold the native splash forever.
    const timer = setTimeout(() => {
      void SplashScreen.hideAsync();
    }, 1200);
    void restoreLocale()
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(timer);
        void SplashScreen.hideAsync();
      });
    return () => clearTimeout(timer);
  }, []);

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
          </Stack>
        </SafeAreaProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

const styles = StyleSheet.create({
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
