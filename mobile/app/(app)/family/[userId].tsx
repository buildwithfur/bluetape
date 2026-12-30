import type { FamilyMember, SyncResponse } from '@bluetape/core/contracts';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../../src/components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useAllWork,
  useMembers,
  useRemoveMember,
  useSync,
  useUpdateMember,
} from '../../../src/api';
import { Choices, Group } from '../../../src/components/Choices';
import { DetailBar } from '../../../src/components/DetailBar';
import { FormError } from '../../../src/components/form';
import { LoginCard } from '../../../src/components/LoginCard';
import { RollAvatar, toPeople } from '../../../src/components/people';
import { AskRow, Rows, SwitchRow, ValueRow } from '../../../src/components/rows';
import { StateView, ui } from '../../../src/components/ui';
import { shortDate, todayInSingapore } from '../../../src/dates';
import { NOBODY } from '../../../src/dayView';
import { useNewLogin } from '../../../src/newLogin';
import { spacing, type } from '../../../src/theme';

function Member({
  member,
  members,
  data,
}: {
  member: FamilyMember;
  members: FamilyMember[];
  data: SyncResponse;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const work = useAllWork(data.role);
  const setRole = useUpdateMember(data.family.id);
  const setAlwaysRings = useUpdateMember(data.family.id);
  const remove = useRemoveMember(data.family.id);
  const { userId, displayName, username } = member;
  const isOwner = data.role === 'owner';
  const { login, forget } = useNewLogin();
  useEffect(() => forget, [forget]);
  const tape = toPeople(members).find((person) => person.userId === userId)!.tape;
  const tasks = work.data?.filter((item) => item.assigneeId === userId).length;
  const role = setRole.isPending ? setRole.variables.role : member.role;

  const removeNow = async () => {
    try {
      await remove.mutateAsync(userId);
      // Their work is what needs looking after next.
      if (tasks) router.replace({ pathname: '/tasks', params: { who: NOBODY } });
      else router.back();
    } catch {
      // The failure shows under the question.
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.head}>
        <RollAvatar label={displayName} tape={tape} size={64} />
        <Text accessibilityRole="header" style={[type.largeTitle, ui.rowText]}>
          {displayName}
        </Text>
      </View>
      {login?.userId === userId && username ? (
        <LoginCard
          family={data.family.name}
          color={tape.color}
          on={tape.on}
          username={username}
          password={login.password}
        />
      ) : null}
      {isOwner ? (
        <Group label={t('family.role')}>
          <Choices
            options={[
              { value: 'user', label: t('family.role.user') },
              { value: 'admin', label: t('family.role.admin') },
            ]}
            value={role === 'user' ? 'user' : 'admin'}
            onChange={(next) => {
              if (next !== role) setRole.mutate({ userId, role: next });
            }}
          />
          <FormError message={setRole.isError ? t('common.saveFailed') : null} />
        </Group>
      ) : null}
      <Rows>
        {member.canSetAlwaysRings ? (
          <SwitchRow
            label={t('alarm.always')}
            value={
              setAlwaysRings.isPending
                ? setAlwaysRings.variables.alwaysRings === true
                : member.alwaysRings
            }
            onChange={(alwaysRings) => setAlwaysRings.mutate({ userId, alwaysRings })}
          />
        ) : null}
        <ValueRow
          label={t('search.tasks')}
          value={tasks === undefined ? '' : String(tasks)}
          onPress={() => router.push({ pathname: '/tasks', params: { who: userId } })}
        />
        <ValueRow
          label={t('family.joined')}
          value={shortDate(todayInSingapore(new Date(member.joinedAt)), i18n.language)}
        />
        {username ? <ValueRow label={t('login.username')} value={`@${username}`} /> : null}
        {member.canResetPassword ? (
          <ValueRow
            label={t('login.resetPasswordAction')}
            onPress={() => router.push({ pathname: '/family/password', params: { userId } })}
          />
        ) : null}
        {isOwner ? (
          <AskRow
            label={t('family.remove')}
            question={t('family.removeConfirm', { name: displayName, family: data.family.name })}
            detail={tasks ? t('family.tasksConfirm', { count: tasks }) : undefined}
            confirm={t('action.remove')}
            busy={remove.isPending}
            onConfirm={() => void removeNow()}
          />
        ) : null}
      </Rows>
      <FormError
        message={
          remove.isError
            ? t('family.removeFailed')
            : setAlwaysRings.isError
              ? t('common.saveFailed')
              : null
        }
      />
    </ScrollView>
  );
}

/** One person, for the owner, or for an admin who looks after them. */
export default function MemberScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  const member = members.data?.find((row) => row.userId === userId);

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar />
      {sync.data && member ? (
        <Member member={member} members={members.data!} data={sync.data} />
      ) : (
        <StateView
          kind={sync.isError || members.isError ? 'error' : 'loading'}
          onRetry={() => void Promise.all([sync.refetch(), members.refetch()])}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 22, paddingHorizontal: spacing.page, paddingBottom: spacing.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
});
