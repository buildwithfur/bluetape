import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSync, useToggleTask } from '../../../src/api';
import { DetailBar } from '../../../src/components/DetailBar';
import { CheckCircle, StateView } from '../../../src/components/ui';
import { dueLabel, formatShortDateInSingapore } from '../../../src/dates';
import { colors, spacing, type } from '../../../src/theme';

export default function TaskDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sync = useSync();
  const toggleTask = useToggleTask();
  const task = sync.data?.tasks.find((row) => row.id === id);

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <DetailBar title="Task" />
      {sync.isPending ? (
        <StateView kind="loading" />
      ) : !task ? (
        <StateView kind="error" message="This task is no longer on today's list." />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.head}>
            <CheckCircle
              checked={task.status === 'done'}
              label={task.status === 'done' ? 'Mark task not done' : 'Mark task done'}
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                toggleTask.mutate(task.id);
              }}
            />
            <Text style={task.status === 'done' ? styles.titleDone : styles.title}>{task.title}</Text>
          </View>
          <Text style={styles.meta}>
            {[dueLabel(task.dueDate), task.status === 'done' ? 'Done' : 'Pending']
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Text style={styles.meta}>Created {formatShortDateInSingapore(task.createdAt)}</Text>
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
  title: { ...type.title, flex: 1, fontSize: 28, lineHeight: 34 },
  titleDone: { ...type.title, flex: 1, fontSize: 28, lineHeight: 34, color: colors.textTertiary, textDecorationLine: 'line-through' },
  meta: { ...type.meta, marginTop: spacing.sm, marginLeft: 34 },
  note: { marginTop: spacing.lg, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle },
  noteText: { ...type.body, fontSize: 15.5, lineHeight: 24 },
});
