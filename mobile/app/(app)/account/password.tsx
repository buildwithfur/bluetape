import { MIN_PASSWORD_LENGTH } from '@bluetape/core/contracts';
import { useUser } from '@clerk/expo';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';
import { Text } from '../../../src/components/Text';
import { authErrorCode } from '../../../src/authErrors';
import { LoginPage, OwnPasswordField } from '../../../src/components/LoginFields';
import { colors, type } from '../../../src/theme';

type Problem = 'current' | 'new' | 'other';

/** Changes the caller's own password. */
export default function ChangePasswordScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user } = useUser();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const tooShort = next.length < MIN_PASSWORD_LENGTH;

  const save = async () => {
    setChecked(true);
    if (!user || !current || tooShort) return;
    setBusy(true);
    setProblem(null);
    try {
      await user.updatePassword({
        currentPassword: current,
        newPassword: next,
        signOutOfOtherSessions: true,
      });
      router.back();
    } catch (error) {
      const code = authErrorCode(error) ?? '';
      if (code === 'form_password_incorrect' || code === 'form_password_validation_failed') {
        setProblem('current');
      } else {
        setProblem(code.startsWith('form_password') ? 'new' : 'other');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <LoginPage
      title={t('login.change')}
      action={t('action.save')}
      busy={busy}
      error={problem === 'other' ? t('common.saveFailed') : null}
      onSubmit={() => void save()}
    >
      <OwnPasswordField
        label={t('login.current')}
        value={current}
        onChangeText={(text) => {
          setCurrent(text);
          setProblem(null);
        }}
        error={problem === 'current' || (checked && !current) ? t('login.wrongPasswordError') : null}
        autoComplete="current-password"
        textContentType="password"
      />
      <OwnPasswordField
        label={t('login.newPassword')}
        value={next}
        onChangeText={(text) => {
          setNext(text);
          setProblem(null);
        }}
        error={
          checked && tooShort
            ? t('login.tooShortError', { count: MIN_PASSWORD_LENGTH })
            : problem === 'new'
              ? t('login.refused.password')
              : null
        }
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <Text style={styles.warning}>{t('login.othersSignOutWarning')}</Text>
    </LoginPage>
  );
}

const styles = StyleSheet.create({
  warning: { ...type.body, color: colors.textSecondary },
});
