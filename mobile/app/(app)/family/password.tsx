import { MIN_PASSWORD_LENGTH, type FamilyMember } from '@bluetape/core/contracts';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Text } from '../../../src/components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMembers, useResetPassword, useSync } from '../../../src/api';
import { DetailBar } from '../../../src/components/DetailBar';
import { LoginPage, MadePasswordField, refusedBecause } from '../../../src/components/LoginFields';
import { RollAvatar, toPeople, type Person } from '../../../src/components/people';
import { StateView, ui } from '../../../src/components/ui';
import { useNewLogin } from '../../../src/newLogin';
import { newPassword } from '../../../src/password';
import { colors, type } from '../../../src/theme';

function ResetPassword({ member, tape }: { member: FamilyMember; tape: Person['tape'] }) {
  const { t } = useTranslation();
  const router = useRouter();
  const reset = useResetPassword(member.familyId);
  const { show } = useNewLogin();
  const [password, setPassword] = useState(newPassword);
  const refused = refusedBecause(reset.error);
  const problem =
    password.length < MIN_PASSWORD_LENGTH
      ? t('login.tooShortError', { count: MIN_PASSWORD_LENGTH })
      : refused
        ? t(`login.refused.${refused}`)
        : null;

  const submit = async () => {
    if (password.length < MIN_PASSWORD_LENGTH) return;
    try {
      await reset.mutateAsync({ userId: member.userId, password });
      show({ userId: member.userId, password });
      router.back();
    } catch {
      // The failure shows by the field or above the button.
    }
  };

  return (
    <LoginPage
      title={t('login.resetPasswordAction')}
      action={t('login.resetPasswordAction')}
      busy={reset.isPending}
      error={reset.isError && !refused ? t('login.notResetError') : null}
      onSubmit={() => void submit()}
    >
      <View style={styles.person}>
        <RollAvatar label={member.displayName} tape={tape} size={44} />
        <View style={ui.rowText}>
          <Text style={ui.rowTitle}>{member.displayName}</Text>
          <Text style={type.meta}>@{member.username}</Text>
        </View>
      </View>
      <MadePasswordField
        label={t('login.newPassword')}
        value={password}
        error={problem}
        onChange={(text) => {
          setPassword(text);
          reset.reset();
        }}
      />
      <Text style={styles.warning}>{t('login.signOutWarning', { name: member.displayName })}</Text>
    </LoginPage>
  );
}

export default function ResetPasswordScreen() {
  const { t } = useTranslation();
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  const person = toPeople(members.data ?? []).find((row) => row.userId === userId);
  const member = members.data?.find((row) => row.userId === userId);

  if (member && person) return <ResetPassword member={member} tape={person.tape} />;
  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar title={t('login.resetPasswordAction')} />
      <StateView
        kind={sync.isError || members.isError ? 'error' : 'loading'}
        onRetry={() => void Promise.all([sync.refetch(), members.refetch()])}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  person: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  warning: { ...type.body, color: colors.textSecondary },
});
