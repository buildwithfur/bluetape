import type { FamilyMember, SyncResponse } from '@bluetape/core/contracts';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { useRemoveMember } from '../api';
import { NOBODY } from '../dayView';
import { tallText } from '../text';
import { colors, type } from '../theme';
import { FormError } from './form';
import { RollAvatar, type Tape } from './people';
import { AskRow } from './rows';
import { ui } from './ui';

/** The top of a person's page. */
export function PersonHead({ member, tape }: { member: FamilyMember; tape: Tape }) {
  const { t } = useTranslation();
  const { displayName, waiting } = member;
  const status = t('family.notJoined');
  return (
    <View style={styles.head}>
      <RollAvatar label={displayName} tape={tape} waiting={waiting} size={64} />
      <View style={ui.rowText}>
        <Text accessibilityRole="header" style={[type.largeTitle, tallText(displayName, 36)]}>
          {displayName}
        </Text>
        {waiting ? <Text style={[styles.status, tallText(status, 16)]}>{status}</Text> : null}
      </View>
    </View>
  );
}

/** The last row of a person's page. */
export function RemoveRow({
  member,
  data,
  tasks,
}: {
  member: FamilyMember;
  data: SyncResponse;
  /** How many they have, once that is known. */
  tasks: number | undefined;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const remove = useRemoveMember(data.family.id);

  const removeNow = async () => {
    try {
      await remove.mutateAsync(member.userId);
      // Their work is what needs looking after next.
      if (tasks) router.replace({ pathname: '/tasks', params: { who: NOBODY } });
      else router.back();
    } catch {
      // The failure shows under the question.
    }
  };

  return (
    <>
      <AskRow
        label={t('family.remove')}
        question={t('family.removeConfirm', { name: member.displayName, family: data.family.name })}
        detail={tasks ? t('family.tasksConfirm', { count: tasks }) : undefined}
        confirm={t('action.remove')}
        busy={remove.isPending}
        onConfirm={() => void removeNow()}
      />
      <FormError message={remove.isError ? t('family.removeFailed') : null} />
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  status: { ...type.meta, fontSize: 16, lineHeight: 22, color: colors.textSecondary },
});
