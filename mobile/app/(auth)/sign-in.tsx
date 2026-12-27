import { useAuth, useSSO } from '@clerk/expo';
import { useSignInWithApple } from '@clerk/expo/apple';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authErrorMessage } from '../../src/authErrors';
import { FormError, LinkButton, PillButton, TapeRoll } from '../../src/components/auth';
import { colors, radius, spacing, type } from '../../src/theme';

const ROLL_MAX_HEIGHT = 430;

export default function WelcomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { isSignedIn } = useAuth();
  const { startSSOFlow } = useSSO();
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const [busy, setBusy] = useState<'google' | 'apple' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    void AppleAuthentication.isAvailableAsync().then(setAppleAvailable).catch(() => undefined);
  }, []);

  if (isSignedIn) return <Redirect href="/" />;

  const signInWith = async (provider: 'google' | 'apple') => {
    if (busy) return;
    setBusy(provider);
    setError(null);
    try {
      const result =
        provider === 'google'
          ? await startSSOFlow({ strategy: 'oauth_google' })
          : await startAppleAuthenticationFlow();
      if (result.createdSessionId && result.setActive) {
        await result.setActive({ session: result.createdSessionId });
      } else if (result.signUp?.status === 'missing_requirements') {
        setError(t('auth.socialNeedsAccount'));
      }
      // Otherwise the person closed the sign-in window, which needs no message.
    } catch (cause) {
      setError(authErrorMessage(cause, t));
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.sm }]}
      bounces={false}
    >
      <TapeRoll height={Math.min(ROLL_MAX_HEIGHT, height * 0.5)} />
      <View style={styles.body}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={styles.title}>
            {t('app.name')}
          </Text>
          <Text style={styles.tagline}>{t('auth.tagline')}</Text>
        </View>

        <View style={styles.actions}>
          <FormError message={error} />
          {appleAvailable ? (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={radius.lg}
              style={styles.appleButton}
              onPress={() => void signInWith('apple')}
            />
          ) : null}
          <PillButton
            tone="outline"
            label={t('login.continueWithGoogle')}
            busy={busy === 'google'}
            disabled={busy !== null}
            onPress={() => void signInWith('google')}
            icon={
              <Image
                source={require('../../assets/google-g.png')}
                style={styles.googleMark}
                resizeMode="contain"
              />
            }
          />
          <LinkButton label={t('auth.useUsername')} onPress={() => router.push('/username')} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1 },
  body: {
    flex: 1,
    justifyContent: 'space-between',
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  heading: { gap: 6 },
  title: { ...type.largeTitle, fontSize: 46, lineHeight: 50, letterSpacing: -1.4 },
  tagline: { ...type.body, fontSize: 18, lineHeight: 25, color: colors.textSecondary },
  actions: { gap: 10 },
  appleButton: { height: 56, width: '100%' },
  googleMark: { width: 20, height: 20 },
});
