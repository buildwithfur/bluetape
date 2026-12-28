import type { FamilyMember, SyncResponse } from '@bluetape/core/contracts';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { useAllWork, useRenamePerson } from '../api';
import { tallText } from '../text';
import { colors, hairline, spacing, type } from '../theme';
import { FormError } from './form';
import { FormScroll } from './FormScroll';
import { InviteWays, usePersonLink } from './InviteWays';
import { NameLine, useNameProblem } from './NameLine';
import { toPeople } from './people';
import { PersonHead, RemoveRow } from './PersonHead';
import { ActionRow, AskRow, Rows, ValueRow } from './rows';
import { Tape } from './Tape';

function RenameRow({
  member,
  members,
  onDone,
}: {
  member: FamilyMember;
  members: FamilyMember[];
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const rename = useRenamePerson(member.familyId, member.userId);
  const problem = useNameProblem(members, member.userId);
  const [name, setName] = useState(member.displayName);
  const [error, setError] = useState<string | null>(null);

  const save = async (typed = name) => {
    const wrong = problem.before(typed);
    setError(wrong);
    if (wrong) return;
    try {
      await rename.mutateAsync(typed.trim());
      onDone();
    } catch (cause) {
      setError(problem.after(typed, cause));
    }
  };
  return (
    <View style={styles.naming}>
      <NameLine
        value={name}
        onChange={(next) => {
          setName(next);
          setError(null);
        }}
        action={t('action.save')}
        tone="accent"
        autoFocus
        busy={rename.isPending}
        error={error}
        onSubmit={(typed) => void save(typed)}
      />
    </View>
  );
}

/** Someone added by name who hasn't joined: how they can, and what they have so far. */
export function WaitingPerson({
  member,
  members,
  data,
}: {
  member: FamilyMember;
  members: FamilyMember[];
  data: SyncResponse;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const work = useAllWork(data.role);
  const { userId, displayName } = member;
  const link = usePersonLink(data.family, userId);
  const [naming, setNaming] = useState(false);
  const [replaced, setReplaced] = useState(0);
  const tape = toPeople(members).find((person) => person.userId === userId)!.tape;
  const tasks = work.data?.filter((item) => item.assigneeId === userId).length;
  const title = t('invite.person', { name: displayName });

  return (
    <FormScroll contentStyle={styles.content}>
      <PersonHead member={member} tape={tape} />
      <View style={styles.bleed}>
        <Tape color={tape.color} size="label">
          <View style={styles.invite}>
            <Text style={[type.title, { color: tape.on }, tallText(title, 24)]}>{title}</Text>
            <InviteWays
              busy={link.busy}
              onLink={() => void link.send()}
              onUsername={() =>
                router.push({ pathname: '/family/login', params: { for: userId } })
              }
            />
          </View>
        </Tape>
      </View>
      <FormError message={link.failed ? t('invite.linkFailed') : null} />
      <Rows>
        <ValueRow
          label={t('search.tasks')}
          value={tasks === undefined ? '' : String(tasks)}
          onPress={() => router.push({ pathname: '/tasks', params: { who: userId } })}
        />
        {naming ? (
          <RenameRow member={member} members={members} onDone={() => setNaming(false)} />
        ) : (
          <ValueRow label={t('family.rename')} onPress={() => setNaming(true)} />
        )}
        <ActionRow
          label={t(link.copied ? 'invite.copied' : 'invite.copy')}
          icon="copy"
          onPress={() => void link.copy()}
        />
        {member.invited ? (
          <AskRow
            // Starts closed again once there is a new link.
            key={replaced}
            label={t('invite.replace')}
            danger={false}
            last={false}
            question={t('invite.replaceConfirm')}
            detail={t('invite.replaceWarning')}
            confirm={t('invite.replaceAction')}
            busy={link.busy}
            onConfirm={() =>
              void link.replace().then((token) => {
                if (token) setReplaced((count) => count + 1);
              })
            }
          />
        ) : null}
        <RemoveRow member={member} data={data} tasks={tasks} />
      </Rows>
    </FormScroll>
  );
}

const styles = StyleSheet.create({
  content: { gap: 22, paddingHorizontal: spacing.page, paddingBottom: spacing.lg },
  // Tape starts at the edge of the screen.
  bleed: { marginHorizontal: -spacing.page },
  invite: { flex: 1, gap: 14, paddingVertical: 10 },
  naming: {
    paddingVertical: 12,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
});
