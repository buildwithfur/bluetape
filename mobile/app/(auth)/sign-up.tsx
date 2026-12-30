import { MIN_PASSWORD_LENGTH } from '@bluetape/core/contracts';
import { useAuth, useSignUp } from '@clerk/expo';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Field, FormError, FormScreen, LinkButton, PillButton } from '../../src/components/form';
import { GoHome } from '../../src/components/GoHome';
import { spacing } from '../../src/theme';
import { useAuthStep } from '../../src/useAuthStep';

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
  const { busy, error, run, failure, clearError } = useAuthStep();

  // The signed-in area sends people without a family on to onboarding.
  if (isSignedIn) return <GoHome />;

  const finish = async () => failure(await signUp.finalize());

  const sendCode = async () => failure(await signUp.verifications.sendEmailCode());

  const create = () =>
    run(async () => {
      if (!email.trim() || !username.trim() || !password) return t('auth.signUpRequired');
      if (password.length < MIN_PASSWORD_LENGTH) {
        return t('login.passwordRequirements', { count: MIN_PASSWORD_LENGTH });
      }
      const createError = failure(await signUp.password({
        emailAddress: email.trim(),
        username: username.trim(),
        password,
      }));
      if (createError) return createError;
      if (signUp.status === 'complete') return finish();

      const sendError = await sendCode();
      if (sendError) return sendError;
      setNeedsCode(true);
      return null;
    });

  const verify = () =>
    run(async () => {
      if (!code.trim()) return t('login.codeRequirements', { count: 6 });
      const verifyError = failure(await signUp.verifications.verifyEmailCode({
        code: code.trim(),
      }));
      if (verifyError) return verifyError;
      return signUp.status === 'complete' ? finish() : t('login.error');
    });

  if (needsCode) {
    return (
      <FormScreen
        title={t('login.verifyEmailTitle')}
        description={email.trim()}
        onBack={() => {
          setNeedsCode(false);
          clearError();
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
        placeholder={t('login.passwordMinimum', { count: MIN_PASSWORD_LENGTH })}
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
          label={t('login.submit')}
          onPress={() => router.back()}
        />
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 10, marginTop: spacing.sm },
});
