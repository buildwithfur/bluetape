import { isClerkAPIResponseError, useAuth, useSignUp } from '@clerk/expo';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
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
import { colors, hairline, radius, spacing, type } from '../../src/theme';

function errorMessage(error: unknown): string {
  if (isClerkAPIResponseError(error)) {
    return error.errors[0]?.longMessage ?? error.errors[0]?.message ?? 'Sign up failed.';
  }
  return error instanceof Error ? error.message : 'Sign up failed.';
}

export default function SignUpScreen() {
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const { signUp, fetchStatus } = useSignUp();
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState<'create' | 'verify' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (isSignedIn) return <Redirect href="/" />;

  const create = async () => {
    if (!email.trim() || !username.trim() || !password) {
      setError('Enter your email, username, and password.');
      return;
    }
    if (password.length < 15) {
      setError('Use at least 15 characters for your password.');
      return;
    }
    setBusy('create');
    setError(null);
    try {
      const { error: createError } = await signUp.password({
        emailAddress: email.trim(),
        username: username.trim(),
        password,
      });
      if (createError) {
        setError(createError.longMessage ?? createError.message);
        return;
      }
      if (signUp.status === 'complete') {
        const { error: finalizeError } = await signUp.finalize();
        if (finalizeError) setError(finalizeError.longMessage ?? finalizeError.message);
        else router.replace('/onboarding');
        return;
      }
      const { error: sendError } = await signUp.verifications.sendEmailCode();
      if (sendError) {
        setError(sendError.longMessage ?? sendError.message);
        return;
      }
      setNeedsCode(true);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const verify = async () => {
    if (!code.trim()) {
      setError('Enter the code from your email.');
      return;
    }
    setBusy('verify');
    setError(null);
    try {
      const { error: verifyError } = await signUp.verifications.verifyEmailCode({
        code: code.trim(),
      });
      if (verifyError) {
        setError(verifyError.longMessage ?? verifyError.message);
        return;
      }
      if (signUp.status !== 'complete') {
        setError('That code did not finish creating your account. Try again.');
        return;
      }
      const { error: finalizeError } = await signUp.finalize();
      if (finalizeError) setError(finalizeError.longMessage ?? finalizeError.message);
      else router.replace('/onboarding');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Image source={require('../../assets/bluetape-mark.png')} style={styles.mark} resizeMode="contain" />
          <Text accessibilityRole="header" style={styles.title}>
            {needsCode ? 'Check your email' : 'Create your account'}
          </Text>
          <Text style={styles.context}>
            {needsCode
              ? `We sent a verification code to ${email.trim()}.`
              : 'Start a household or join one with an invite code.'}
          </Text>

          {needsCode ? (
            <View style={styles.fields}>
              <View style={styles.field}>
                <Text style={styles.label}>Verification code</Text>
                <TextInput
                  value={code}
                  onChangeText={setCode}
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  placeholder="Code from your email"
                  placeholderTextColor={colors.textTertiary}
                  accessibilityLabel="Verification code"
                  style={styles.input}
                />
              </View>
            </View>
          ) : (
            <View style={styles.fields}>
              <View style={styles.field}>
                <Text style={styles.label}>Email</Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  autoComplete="email"
                  placeholder="you@example.com"
                  placeholderTextColor={colors.textTertiary}
                  accessibilityLabel="Email"
                  style={styles.input}
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Username</Text>
                <TextInput
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="username"
                  autoComplete="username-new"
                  placeholder="e.g. sara"
                  placeholderTextColor={colors.textTertiary}
                  accessibilityLabel="Username"
                  style={styles.input}
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Password</Text>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="newPassword"
                  autoComplete="new-password"
                  placeholder="At least 15 characters"
                  placeholderTextColor={colors.textTertiary}
                  accessibilityLabel="Password"
                  style={styles.input}
                />
              </View>
            </View>
          )}

          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

          <Pressable
            accessibilityRole="button"
            disabled={busy !== null || fetchStatus === 'fetching'}
            onPress={needsCode ? verify : create}
            style={({ pressed }) => [styles.primary, (busy !== null || pressed) && styles.primaryPressed]}
          >
            {busy ? (
              <ActivityIndicator color={colors.textOnAccent} />
            ) : (
              <Text style={styles.primaryText}>{needsCode ? 'Verify and continue' : 'Create account'}</Text>
            )}
          </Pressable>

          <Pressable accessibilityRole="button" onPress={() => router.replace('/sign-in')} hitSlop={8}>
            <Text style={styles.linkText}>Already have an account? Sign in</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.page, paddingVertical: spacing.xl },
  mark: { width: 64, height: 64, marginBottom: spacing.md },
  title: { ...type.largeTitle, fontSize: 32 },
  context: { ...type.body, color: colors.textSecondary, marginTop: 6, marginBottom: spacing.lg },
  fields: { gap: spacing.md },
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
  linkText: { ...type.meta, color: colors.orange800, textAlign: 'center', marginTop: spacing.lg },
});
