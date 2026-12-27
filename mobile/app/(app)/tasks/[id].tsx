import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMembers, useSync, useToggleTask } from '../../../src/api';
import { DetailBar } from '../../../src/components/DetailBar';
import { CheckCircle, StateView } from '../../../src/components/ui';
import { shortDate } from '../../../src/dates';
import { clockParts } from '../../../src/day';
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
  const details = [
    person?.displayName,
    task?.dueDate ? t('task.due', { date: shortDate(task.dueDate, i18n.language) }) : null,
    time ? `${time.clock} ${time.half}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <DetailBar title={t('task.title')} />
      {sync.isPending ? (
        <StateView kind="loading" />
      ) : !task ? (
        <StateView kind="error" message={t('task.notFound')} />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.head}>
            <CheckCircle
              checked={task.status === 'done'}
              label={t(task.status === 'done' ? 'today.markNotDone' : 'today.markDone', { title: task.title })}
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                toggleTask.mutate(task.id);
              }}
            />
            <Text style={task.status === 'done' ? styles.titleDone : styles.title}>{task.title}</Text>
          </View>
          {details ? <Text style={styles.meta}>{details}</Text> : null}
          {task.note ? (
            <View style={styles.note}>
              <Text style={styles.noteText}>{task.note}</Text>
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.page, paddingTop: spacing.lg, paddingBottom: spacing.xxl },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  title: { ...type.title, flex: 1, marginTop: 5, fontSize: 28, lineHeight: 34 },
  titleDone: { ...type.title, flex: 1, marginTop: 5, fontSize: 28, lineHeight: 34, color: colors.textTertiary, textDecorationLine: 'line-through' },
  meta: { ...type.meta, marginTop: spacing.sm, marginLeft: 44 },
  note: { marginTop: spacing.lg, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle },
  noteText: { ...type.body, fontSize: 15.5, lineHeight: 24 },
});
