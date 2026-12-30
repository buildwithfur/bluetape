import { useAuth, useSignIn } from '@clerk/expo';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Field, FormError, FormScreen, LinkButton, PillButton } from '../../src/components/form';
import { GoHome } from '../../src/components/GoHome';
import { colors, spacing } from '../../src/theme';
import { useAuthStep } from '../../src/useAuthStep';

export default function UsernameSignInScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const { signIn } = useSignIn();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [revealPassword, setRevealPassword] = useState(false);
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const { busy, error, run, failure, clearError } = useAuthStep();

  if (isSignedIn) return <GoHome />;

  const finish = async () => failure(await signIn.finalize());

  const sendCode = async () => failure(await signIn.mfa.sendEmailCode());

  const submitPassword = () =>
    run(async () => {
      if (!identifier.trim() || !password) return t('auth.identifierRequired');

      const passwordError = failure(await signIn.password({
        identifier: identifier.trim(),
        password,
      }));
      if (passwordError) return passwordError;
      if (signIn.status === 'complete') return finish();

      // Clerk asks for an emailed code the first time an account uses a new phone.
      if (signIn.status === 'needs_second_factor' || signIn.status === 'needs_client_trust') {
        const emailFactor = signIn.supportedSecondFactors.find(
          (factor) => factor.strategy === 'email_code',
        );
        if (!emailFactor) return t('auth.unsupportedVerification');
        const sendError = await sendCode();
        if (sendError) return sendError;
        setCode('');
        setCodeSentTo(emailFactor.safeIdentifier);
        return null;
      }
      return t('auth.incomplete');
    });

  const submitCode = () =>
    run(async () => {
      if (!code.trim()) return t('login.codeRequirements', { count: 6 });
      const codeError = failure(await signIn.mfa.verifyEmailCode({ code: code.trim() }));
      if (codeError) return codeError;
      return signIn.status === 'complete' ? finish() : t('auth.incomplete');
    });

  if (codeSentTo !== null) {
    return (
      <FormScreen
        title={t('login.verifyEmailTitle')}
        description={codeSentTo}
        onBack={() => {
          setCodeSentTo(null);
          clearError();
        }}
      >
        <Field
          key="code"
          label={t('login.verificationCode')}
          value={code}
          onChangeText={setCode}
          onSubmitEditing={submitCode}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          autoFocus
        />
        <FormError message={error} />
        <View style={styles.actions}>
          <PillButton label={t('login.verifyEmailAction')} busy={busy} onPress={submitCode} />
          <LinkButton label={t('login.resendCode')} onPress={() => void run(sendCode)} />
        </View>
      </FormScreen>
    );
  }

  return (
    <FormScreen title={t('login.submit')} onBack={() => router.back()}>
      <Field
        label={t('auth.identifier')}
        value={identifier}
        onChangeText={setIdentifier}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        returnKeyType="next"
      />
      <Field
        label={t('login.password')}
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={submitPassword}
        secureTextEntry={!revealPassword}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        trailing={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(revealPassword ? 'auth.hidePassword' : 'auth.showPassword')}
            onPress={() => setRevealPassword((value) => !value)}
            style={styles.reveal}
          >
            <Ionicons
              name={revealPassword ? 'eye-off-outline' : 'eye-outline'}
              size={22}
              color={colors.textSecondary}
            />
          </Pressable>
        }
      />
      <FormError message={error} />
      <View style={styles.actions}>
        <PillButton label={t('login.submit')} busy={busy} onPress={submitPassword} />
        <LinkButton
          label={t('login.forgotPassword')}
          onPress={() =>
            router.push({ pathname: '/reset-password', params: { identifier: identifier.trim() } })
          }
        />
        <LinkButton
          label={t('login.createAccount')}
          onPress={() => router.push('/sign-up')}
        />
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 10, marginTop: spacing.sm },
  reveal: { width: 52, height: 56, alignItems: 'center', justifyContent: 'center' },
});
