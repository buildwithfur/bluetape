import { useAuth, useSSO } from '@clerk/expo';
import { useSignInWithApple } from '@clerk/expo/apple';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Image,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Text } from '../../src/components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiBaseUrl } from '../../src/api';
import { authErrorMessage } from '../../src/authErrors';
import { FormError, LinkButton, PillButton, SmallButton, TapeRoll } from '../../src/components/form';
import { GoHome } from '../../src/components/GoHome';
import { LanguageSheet } from '../../src/components/LanguageSheet';
import { LineIcon } from '../../src/components/LineIcon';
import { RoundButton } from '../../src/components/ui';
import { languageOptions } from '../../src/i18n';
import { useOnPhone } from '../../src/onPhone/OnPhone';
import { startOnPhone } from '../../src/onPhone/store';
import { finishSocialSignUp } from '../../src/socialSignUp';
import { colors, radius, spacing, type } from '../../src/theme';

const ROLL_MAX_HEIGHT = 430;

export default function WelcomeScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { isSignedIn } = useAuth();
  const onPhone = useOnPhone();
  const { startSSOFlow } = useSSO();
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const [busy, setBusy] = useState<'google' | 'apple' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    void AppleAuthentication.isAvailableAsync().then(setAppleAvailable).catch(() => undefined);
  }, []);

  if (isSignedIn) return <GoHome />;

  const signInWith = async (provider: 'google' | 'apple') => {
    if (busy) return;
    setBusy(provider);
    setError(null);
    try {
      const result =
        provider === 'google'
          ? await startSSOFlow({ strategy: 'oauth_google' })
          : await startAppleAuthenticationFlow();
      const { signUp, setActive } = result;
      const unfinished = signUp?.status === 'missing_requirements' ? signUp : null;
      const session =
        result.createdSessionId || (unfinished && (await finishSocialSignUp(unfinished)));
      if (session && setActive) {
        await setActive({ session });
      } else if (unfinished) {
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
      {onPhone ? (
        <View style={[styles.back, { top: insets.top + 12 }]}>
          <RoundButton
            plain
            icon="back"
            label={t('action.back')}
            onPress={() => router.dismissTo('/')}
          />
        </View>
      ) : null}
      <View style={[styles.language, { top: insets.top + 12 }]}>
        <SmallButton
          icon={<LineIcon name="globe" />}
          label={languageOptions.find(({ locale }) => locale === i18n.language)?.nativeName ?? ''}
          onPress={() => setLanguageOpen(true)}
        />
      </View>
      <LanguageSheet open={languageOpen} onClose={() => setLanguageOpen(false)} />
      <View style={styles.body}>
        <Text accessibilityRole="header" style={styles.title}>
          {t('app.name')}
        </Text>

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
          <View style={styles.links}>
            <LinkButton label={t('auth.identifier')} onPress={() => router.push('/username')} />
            <LinkButton label={t('login.createAccount')} onPress={() => router.push('/sign-up')} />
            {onPhone ? null : (
              <LinkButton
                label={t('login.withoutAccount')}
                onPress={() => {
                  startOnPhone();
                  router.replace('/');
                }}
              />
            )}
          </View>
          <View style={styles.links}>
            <LinkButton
              label={t('account.terms')}
              onPress={() => void Linking.openURL(`${apiBaseUrl}/terms`)}
            />
            <LinkButton
              label={t('account.privacyPolicy')}
              onPress={() => void Linking.openURL(`${apiBaseUrl}/privacy`)}
            />
          </View>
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
  back: { position: 'absolute', left: spacing.page },
  language: { position: 'absolute', right: spacing.page },
  title: { ...type.largeTitle, fontSize: 46, lineHeight: 50, letterSpacing: -1.4 },
  actions: { gap: 10 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-evenly', columnGap: 16 },
  appleButton: { height: 56, width: '100%' },
  googleMark: { width: 20, height: 20 },
});
