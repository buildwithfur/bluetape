import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMembers, useSync, useToggleTask } from '../../../src/api';
import { DetailBar } from '../../../src/components/DetailBar';
import { CheckCircle, StateView, ui } from '../../../src/components/ui';
import { shortDate } from '../../../src/dates';
import { clockParts } from '../../../src/day';
import { plainText } from '../../../src/text';
import { colors, spacing, type } from '../../../src/theme';

export default function TaskDetailScreen() {
  const { t, i18n } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const sync = useSync();
  const toggleTask = useToggleTask();
  const task = sync.data?.tasks.find((row) => row.id === id);
  const members = useMembers(sync.data?.family.id);
  const person = members.data?.find((member) => member.userId === task?.assigneeId);
  const time = task?.timeOfDay ? clockParts(task.timeOfDay) : null;
  const done = task?.status === 'done';
  const title = plainText(task?.title ?? '');
  const details = [
    person?.displayName,
    task?.dueDate ? t('task.due', { date: shortDate(task.dueDate, i18n.language) }) : null,
    time ? `${time.clock} ${time.half}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar title={t('task.title')} />
      {!task ? (
        <StateView
          kind={sync.isPending ? 'loading' : 'error'}
          message={sync.data ? t('task.notFound') : undefined}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.head}>
            <CheckCircle
              checked={done}
              label={t(done ? 'today.markNotDone' : 'today.markDone', { title })}
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                toggleTask.mutate(task.id);
              }}
            />
            <Text style={[styles.title, done && ui.done]}>{title}</Text>
          </View>
          {details ? <Text style={styles.details}>{details}</Text> : null}
          {task.note ? <Text style={styles.note}>{plainText(task.note)}</Text> : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.page, paddingVertical: spacing.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  title: { ...type.title, flex: 1, marginTop: 7 },
  details: { ...type.body, color: colors.textSecondary, marginLeft: 44 },
  note: { ...type.body, fontSize: 17, lineHeight: 25, marginLeft: 44 },
});
