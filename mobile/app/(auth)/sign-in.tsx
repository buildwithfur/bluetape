import {
  isClerkAPIResponseError,
  useAuth,
  useSignIn,
  useSSO,
} from '@clerk/expo';
import { useSignInWithApple } from '@clerk/expo/apple';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { colors, hairline, radius, spacing, type } from '../../src/theme';

function errorMessage(error: unknown): string {
  if (isClerkAPIResponseError(error)) {
    return error.errors[0]?.longMessage ?? error.errors[0]?.message ?? 'Sign in failed.';
  }
  return error instanceof Error ? error.message : 'Sign in failed.';
}

export default function SignInScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const { signIn, fetchStatus } = useSignIn();
  const { startSSOFlow } = useSSO();
  const { startAppleAuthenticationFlow } = useSignInWithApple();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [revealPassword, setRevealPassword] = useState(false);
  const [busy, setBusy] = useState<'password' | 'code' | 'google' | 'apple' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    void AppleAuthentication.isAvailableAsync().then(setAppleAvailable).catch(() => undefined);
  }, []);

  if (isSignedIn) return <Redirect href="/" />;

  const clerkLoading = fetchStatus === 'fetching';

  const finishLegacy = async (
    sessionId: string | null | undefined,
    setActiveSession: ((params: { session: string }) => Promise<void>) | undefined,
  ) => {
    if (sessionId && setActiveSession) {
      await setActiveSession({ session: sessionId });
      return true;
    }
    return false;
  };

  const submitPassword = async () => {
    if (!identifier.trim() || !password) {
      setError('Enter your email or username and password.');
      return;
    }

    setBusy('password');
    setError(null);
    try {
      const { error: passwordError } = await signIn.password({
        identifier: identifier.trim(),
        password,
      });

      if (passwordError) {
        setError(passwordError.longMessage ?? passwordError.message);
        return;
      }

      if (signIn.status !== 'complete') {
        if (
          signIn.status === 'needs_second_factor' ||
          signIn.status === 'needs_client_trust'
        ) {
          setNeedsCode(true);
          setError(null);
          return;
        }
        setError('Sign in could not be completed. Contact your household owner.');
        return;
      }

      const { error: finalizeError } = await signIn.finalize();
      if (finalizeError) {
        setError(finalizeError.longMessage ?? finalizeError.message);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const submitCode = async () => {
    if (!code.trim()) {
      setError('Enter the code from your email.');
      return;
    }
    setBusy('code');
    setError(null);
    try {
      const { error: codeError } = await signIn.emailCode.verifyCode({ code: code.trim() });
      if (codeError) {
        setError(codeError.longMessage ?? codeError.message);
        return;
      }
      if (signIn.status !== 'complete') {
        setError('That code did not complete sign-in. Try again or resend a code.');
        return;
      }
      const { error: finalizeError } = await signIn.finalize();
      if (finalizeError) setError(finalizeError.longMessage ?? finalizeError.message);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const resendCode = async () => {
    setError(null);
    try {
      const { error: resendError } = await signIn.emailCode.sendCode();
      if (resendError) setError(resendError.longMessage ?? resendError.message);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const submitGoogle = async () => {
    setBusy('google');
    setError(null);
    try {
      const result = await startSSOFlow({ strategy: 'oauth_google' });
      const done = await finishLegacy(result.createdSessionId, result.setActive);
      if (!done) setError('Google sign-in could not be completed.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const submitApple = async () => {
    setBusy('apple');
    setError(null);
    try {
      const result = await startAppleAuthenticationFlow();
      const done = await finishLegacy(result.createdSessionId, result.setActive);
      if (!done) setError('Apple sign-in could not be completed.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <Image
            source={require('../../assets/bluetape-mark.png')}
            style={styles.mark}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
          />
          <Text accessibilityRole="header" style={styles.title}>
            Welcome back
          </Text>
          <Text style={styles.context}>
            Sign in to your household.
          </Text>

          {appleAvailable ? (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={radius.xs}
              style={styles.appleButton}
              onPress={submitApple}
            />
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
            disabled={busy !== null || clerkLoading}
            onPress={submitGoogle}
            style={({ pressed }) => [styles.googleButton, pressed && styles.pressed]}
          >
            {busy === 'google' ? (
              <ActivityIndicator color={colors.textSecondary} />
            ) : (
              <>
                <Image
                  source={require('../../assets/google-g.png')}
                  style={styles.googleMark}
                  resizeMode="contain"
                />
                <Text style={styles.googleText}>Continue with Google</Text>
              </>
            )}
          </Pressable>

          <View style={styles.fields}>
            <View style={styles.field}>
              <Text style={styles.label}>Email or username</Text>
              <TextInput
                value={identifier}
                onChangeText={setIdentifier}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                textContentType="username"
                keyboardType="email-address"
                placeholder="you@example.com"
                placeholderTextColor={colors.textTertiary}
                accessibilityLabel="Email or username"
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!revealPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="current-password"
                  textContentType="password"
                  onSubmitEditing={submitPassword}
                  returnKeyType="go"
                  placeholder="Your password"
                  placeholderTextColor={colors.textTertiary}
                  accessibilityLabel="Password"
                  style={[styles.input, styles.passwordInput]}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={revealPassword ? 'Hide password' : 'Show password'}
                  hitSlop={8}
                  onPress={() => setRevealPassword((value) => !value)}
                  style={styles.revealButton}
                >
                  <Text style={styles.revealText}>{revealPassword ? 'Hide' : 'Show'}</Text>
                </Pressable>
              </View>
            </View>
          </View>

          {needsCode ? (
            <View style={styles.fields}>
              <View style={styles.field}>
                <Text style={styles.label}>Verification code</Text>
                <TextInput
                  value={code}
                  onChangeText={setCode}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  placeholder="6-digit code from your email"
                  placeholderTextColor={colors.textTertiary}
                  accessibilityLabel="Verification code"
                  style={styles.input}
                />
              </View>
              <Pressable accessibilityRole="button" onPress={resendCode} hitSlop={8}>
                <Text style={styles.linkText}>Resend code</Text>
              </Pressable>
            </View>
          ) : null}

          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy !== null || clerkLoading, busy: busy === 'password' || busy === 'code' }}
            disabled={busy !== null || clerkLoading}
            onPress={needsCode ? submitCode : submitPassword}
            style={({ pressed }) => [
              styles.primary,
              (busy !== null || pressed) && styles.primaryPressed,
            ]}
          >
            {busy === 'password' || busy === 'code' ? (
              <ActivityIndicator color={colors.textOnAccent} />
            ) : (
              <Text style={styles.primaryText}>{needsCode ? 'Verify code' : 'Sign in'}</Text>
            )}
          </Pressable>

          <Pressable accessibilityRole="button" onPress={() => router.push('/sign-up')} hitSlop={8} style={styles.signUpLink}>
            <Text style={styles.linkText}>New to Bluetape? Create an account</Text>
          </Pressable>
          <Text style={styles.footMuted}>{t('app.name')}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.page,
    paddingVertical: spacing.xl,
  },
  mark: { width: 64, height: 64, marginBottom: spacing.md },
  title: { ...type.largeTitle, fontSize: 32 },
  context: {
    ...type.body,
    color: colors.textSecondary,
    marginTop: 6,
    marginBottom: spacing.lg,
  },
  appleButton: { height: 48, width: '100%', marginBottom: 10 },
  googleButton: {
    height: 48,
    width: '100%',
    borderRadius: radius.xs,
    borderWidth: hairline,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleMark: { width: 20, height: 20 },
  googleText: { ...type.button, color: colors.ink },
  pressed: { backgroundColor: colors.surfaceActive },
  fields: { marginTop: spacing.lg, gap: spacing.md },
  field: { gap: 6 },
  label: { ...type.section, letterSpacing: 1.0 },
  input: {
    minHeight: 48,
    borderRadius: radius.xs,
    borderWidth: hairline,
    borderColor: colors.border,
    backgroundColor: colors.surfaceFloating,
    paddingHorizontal: 12,
    color: colors.ink,
    fontFamily: type.body.fontFamily,
    fontSize: 16,
  },
  passwordWrap: { position: 'relative' },
  passwordInput: { paddingRight: 64 },
  revealButton: { position: 'absolute', right: 4, top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 10 },
  revealText: { ...type.meta, color: colors.ink700 },
  linkText: { ...type.meta, color: colors.orange800, marginTop: -4 },
  signUpLink: { marginTop: spacing.md, paddingVertical: spacing.sm, alignSelf: 'center' },
  error: { ...type.body, color: colors.errorText, marginTop: spacing.md, fontSize: 14 },
  primary: {
    marginTop: spacing.lg,
    minHeight: 48,
    borderRadius: radius.xs,
    backgroundColor: colors.orange800,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryPressed: { backgroundColor: colors.orange900, opacity: 0.9 },
  primaryText: { ...type.button, color: colors.textOnAccent },
  foot: {
    ...type.meta,
    color: colors.textTertiary,
    marginTop: spacing.lg,
    lineHeight: 17,
  },
  footMuted: { ...type.meta, color: colors.textDisabled, marginTop: spacing.lg },
});
