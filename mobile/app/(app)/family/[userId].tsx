import type { FamilyMember, SyncResponse } from '@bluetape/core/contracts';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet } from 'react-native';
import {
  useAllWork,
  useMembers,
  useSync,
  useUpdateMember,
} from '../../../src/api';
import { useAiPermission } from '../../../src/aiPermission';
import { canTalkTo } from '../../../src/talk';
import { Choices, Group } from '../../../src/components/Choices';
import { DetailBar } from '../../../src/components/DetailBar';
import { FormError } from '../../../src/components/form';
import { KeyboardScreen } from '../../../src/components/KeyboardScreen';
import { LoginCard } from '../../../src/components/LoginCard';
import { toPeople } from '../../../src/components/people';
import { PersonHead, RemoveRow } from '../../../src/components/PersonHead';
import { Rows, SwitchRow, ValueRow } from '../../../src/components/rows';
import { SamePerson } from '../../../src/components/SamePerson';
import { StateView } from '../../../src/components/ui';
import { WaitingPerson } from '../../../src/components/WaitingPerson';
import { shortDate, todayInSingapore } from '../../../src/dates';
import { useNewLogin } from '../../../src/newLogin';
import { couldBe } from '../../../src/person';
import { spacing } from '../../../src/theme';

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
  const { userId, username } = member;
  const { withTalk } = useAiPermission();
  const isOwner = data.role === 'owner';
  const { login, forget } = useNewLogin();
  useEffect(() => forget, [forget]);
  const people = toPeople(members);
  const tape = people.find((person) => person.userId === userId)!.tape;
  const candidates = couldBe(member, members, data.role).map((row) => row.userId);
  const tasksOf = (id: string) => work.data?.filter((item) => item.assigneeId === id).length;
  const tasks = tasksOf(userId);
  const role = setRole.isPending ? setRole.variables.role : member.role;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <PersonHead member={member} tape={tape} />
      {login?.userId === userId && username ? (
        <LoginCard
          family={data.family.name}
          color={tape.color}
          on={tape.on}
          username={username}
          password={login.password}
        />
      ) : null}
      {candidates.length > 0 ? (
        <SamePerson
          member={member}
          waiting={people.filter((person) => candidates.includes(person.userId))}
          tasksOf={tasksOf}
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
        {canTalkTo(data, member) ? (
          <ValueRow
            label={t('talk.title')}
            onPress={() =>
              withTalk(() => router.push({ pathname: '/talk/speak', params: { userId } }))
            }
          />
        ) : null}
        {username ? <ValueRow label={t('login.username')} value={`@${username}`} /> : null}
        {member.canResetPassword ? (
          <ValueRow
            label={t('login.resetPasswordAction')}
            onPress={() => router.push({ pathname: '/family/password', params: { userId } })}
          />
        ) : null}
        {isOwner ? <RemoveRow member={member} data={data} tasks={tasks} /> : null}
      </Rows>
      <FormError message={setAlwaysRings.isError ? t('common.saveFailed') : null} />
    </ScrollView>
  );
}

/** One person, for those who can do something for them. */
export default function MemberScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  const member = members.data?.find((row) => row.userId === userId);

  return (
    <KeyboardScreen>
      <DetailBar />
      {sync.data && member ? (
        member.waiting ? (
          <WaitingPerson member={member} members={members.data!} data={sync.data} />
        ) : (
          <Member member={member} members={members.data!} data={sync.data} />
        )
      ) : (
        <StateView
          kind={sync.isError || members.isError ? 'error' : 'loading'}
          onRetry={() => void Promise.all([sync.refetch(), members.refetch()])}
        />
      )}
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 22, paddingHorizontal: spacing.page, paddingBottom: spacing.lg },
});
