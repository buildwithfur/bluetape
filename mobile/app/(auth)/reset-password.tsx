import { MIN_PASSWORD_LENGTH } from '@bluetape/core/contracts';
import { useAuth, useSignIn } from '@clerk/expo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Field, FormError, FormScreen, LinkButton, PillButton } from '../../src/components/form';
import { GoHome } from '../../src/components/GoHome';
import { spacing } from '../../src/theme';
import { useAuthStep } from '../../src/useAuthStep';

export default function ResetPasswordScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ identifier?: string }>();
  const { isSignedIn } = useAuth();
  const { signIn } = useSignIn();
  const { busy, error, run, failure, clearError } = useAuthStep();
  const [identifier, setIdentifier] = useState(params.identifier ?? '');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');

  if (isSignedIn) return <GoHome />;

  const sendCode = () =>
    run(async () => {
      if (!identifier.trim()) return t('auth.resetIdentifierRequired');
      const message =
        failure(await signIn.create({ identifier: identifier.trim() })) ??
        failure(await signIn.resetPasswordEmailCode.sendCode());
      if (!message) setCodeSent(true);
      return message;
    });

  const reset = () =>
    run(async () => {
      if (!code.trim()) return t('login.codeRequirements', { count: 6 });
      if (password.length < MIN_PASSWORD_LENGTH) {
        return t('login.passwordRequirements', { count: MIN_PASSWORD_LENGTH });
      }
      // A code works once, so a refused password must not send it again.
      if (signIn.status !== 'needs_new_password') {
        const message = failure(
          await signIn.resetPasswordEmailCode.verifyCode({ code: code.trim() }),
        );
        if (message) return message;
      }
      const message = failure(await signIn.resetPasswordEmailCode.submitPassword({ password }));
      if (message) return message;
      return signIn.status === 'complete' ? failure(await signIn.finalize()) : t('auth.incomplete');
    });

  if (!codeSent) {
    return (
      <FormScreen title={t('login.resetPasswordAction')} onBack={() => router.back()}>
        <Field
          key="identifier"
          label={t('auth.identifier')}
          value={identifier}
          onChangeText={setIdentifier}
          onSubmitEditing={sendCode}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          textContentType="username"
          returnKeyType="go"
        />
        <FormError message={error} />
        <View style={styles.actions}>
          <PillButton label={t('login.sendResetCode')} busy={busy} onPress={sendCode} />
        </View>
      </FormScreen>
    );
  }

  return (
    <FormScreen
      title={t('login.resetPasswordAction')}
      description={identifier.trim()}
      onBack={() => {
        setCodeSent(false);
        clearError();
      }}
    >
      <Field
        key="code"
        label={t('login.verificationCode')}
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        autoFocus
      />
      <Field
        key="password"
        label={t('login.newPassword')}
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={reset}
        placeholder={t('login.passwordMinimum', { count: MIN_PASSWORD_LENGTH })}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="newPassword"
        autoComplete="new-password"
      />
      <FormError message={error} />
      <View style={styles.actions}>
        <PillButton label={t('login.resetPasswordAction')} busy={busy} onPress={reset} />
        <LinkButton label={t('login.resendCode')} onPress={sendCode} />
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 10, marginTop: spacing.sm },
});
