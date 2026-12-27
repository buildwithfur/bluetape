import { useAuth, useSignUp } from '@clerk/expo';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { authErrorMessage } from '../../src/authErrors';
import { Field, FormError, FormScreen, LinkButton, PillButton } from '../../src/components/auth';
import { spacing } from '../../src/theme';

/** Matches the password rule set in Clerk. */
const MIN_PASSWORD_LENGTH = 15;

export default function SignUpScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const { signUp } = useSignUp();
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The signed-in area sends people without a family on to onboarding.
  if (isSignedIn) return <Redirect href="/" />;

  /** Runs one sign-up step. The step returns a message when it could not finish. */
  const run = async (step: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setError(await step());
    } catch (cause) {
      setError(authErrorMessage(cause, t));
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    const { error: finalizeError } = await signUp.finalize();
    return finalizeError ? authErrorMessage(finalizeError, t) : null;
  };

  const sendCode = async () => {
    const { error: sendError } = await signUp.verifications.sendEmailCode();
    return sendError ? authErrorMessage(sendError, t) : null;
  };

  const create = () =>
    run(async () => {
      if (!email.trim() || !username.trim() || !password) return t('auth.signUpRequired');
      if (password.length < MIN_PASSWORD_LENGTH) {
        return t('login.passwordRequirements', { count: MIN_PASSWORD_LENGTH });
      }
      const { error: createError } = await signUp.password({
        emailAddress: email.trim(),
        username: username.trim(),
        password,
      });
      if (createError) return authErrorMessage(createError, t);
      if (signUp.status === 'complete') return finish();

      const sendError = await sendCode();
      if (sendError) return sendError;
      setNeedsCode(true);
      return null;
    });

  const verify = () =>
    run(async () => {
      if (!code.trim()) return t('login.codeRequirements', { count: 6 });
      const { error: verifyError } = await signUp.verifications.verifyEmailCode({
        code: code.trim(),
      });
      if (verifyError) return authErrorMessage(verifyError, t);
      return signUp.status === 'complete' ? finish() : t('login.error');
    });

  if (needsCode) {
    return (
      <FormScreen
        title={t('login.verifyEmailTitle')}
        description={t('login.verifyEmailInstructions', { email: email.trim() })}
        onBack={() => {
          setNeedsCode(false);
          setError(null);
        }}
      >
        <Field
          key="code"
          label={t('login.verificationCode')}
          value={code}
          onChangeText={setCode}
          onSubmitEditing={verify}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          autoFocus
        />
        <FormError message={error} />
        <View style={styles.actions}>
          <PillButton label={t('login.verifyEmailAction')} busy={busy} onPress={verify} />
          <LinkButton label={t('login.resendCode')} onPress={() => void run(sendCode)} />
        </View>
      </FormScreen>
    );
  }

  return (
    <FormScreen
      title={t('login.createAccount')}
      description={t('auth.signUpDescription')}
      onBack={() => router.back()}
    >
      <Field
        label={t('login.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        autoComplete="email"
      />
      <Field
        label={t('login.username')}
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="username"
        autoComplete="username-new"
      />
      <Field
        label={t('login.password')}
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={create}
        placeholder={t('login.passwordHint', { count: MIN_PASSWORD_LENGTH })}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="newPassword"
        autoComplete="new-password"
      />
      <FormError message={error} />
      <View style={styles.actions}>
        <PillButton label={t('login.createAccount')} busy={busy} onPress={create} />
        <LinkButton
          label={`${t('login.haveAccount')} ${t('login.submit')}`}
          onPress={() => router.back()}
        />
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 10, marginTop: spacing.sm },
});
