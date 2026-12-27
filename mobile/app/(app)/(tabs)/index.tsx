import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAddTask, useSync, useToggleRoutine, useToggleTask } from '../../../src/api';
import { CheckCircle, InlineAddRow, PageHeader, SectionLabel, StateView, ui } from '../../../src/components/ui';
import { dueLabel, kickerForDate, todayInSingapore } from '../../../src/dates';
import { colors, fonts, hairline, radius, spacing, type } from '../../../src/theme';

const FREQUENCY_LABEL: Record<string, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
};

export default function TodayScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const date = todayInSingapore();
  const sync = useSync(date);
  const toggleRoutine = useToggleRoutine(date);
  const toggleTask = useToggleTask();
  const addTask = useAddTask();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await sync.refetch();
    setRefreshing(false);
  };

  if (sync.isPending) {
    return (
      <SafeAreaView edges={['top']} style={ui.screen}>
        <View style={ui.content}>
          <PageHeader kicker={kickerForDate(date)} title="Today" />
          <StateView kind="loading" />
        </View>
      </SafeAreaView>
    );
  }

  if (sync.isError || !sync.data) {
    return (
      <SafeAreaView edges={['top']} style={ui.screen}>
        <View style={ui.content}>
          <PageHeader kicker={kickerForDate(date)} title="Today" />
          <StateView
            kind="error"
            message={sync.error instanceof Error ? sync.error.message : undefined}
            onRetry={() => void sync.refetch()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const data = sync.data;
  const doneCount =
    data.routines.filter((routine) => routine.isDone).length +
    data.tasks.filter((task) => task.status === 'done').length;
  const totalCount = data.routines.length + data.tasks.length;
  const progress = totalCount > 0 ? doneCount / totalCount : 0;
  const pinnedRule = data.pinnedRules[0];

  const haptic = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  };

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textTertiary} />
        }
      >
        <PageHeader
          kicker={kickerForDate(date)}
          title={t('today.today', { defaultValue: 'Today' })}
          subtitle={data.family.name}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Signed in as ${data.profile.displayName}`}
              style={ui.iconButton}
              onPress={() => router.push('/more')}
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{data.profile.displayName.charAt(0).toUpperCase()}</Text>
              </View>
            </Pressable>
          }
        />

        {pinnedRule ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Rule: ${pinnedRule.title}`}
            onPress={() => router.push(`/rules/${pinnedRule.id}`)}
            style={styles.callout}
          >
            <Ionicons name="alert-circle" size={16} color={colors.warningText} />
            <Text style={styles.calloutText} numberOfLines={2}>
              {pinnedRule.title}
            </Text>
            <Ionicons name="chevron-forward" size={15} color={colors.warningText} />
          </Pressable>
        ) : null}

        {totalCount > 0 ? (
          <View style={styles.progressBlock}>
            <View style={styles.progressTop}>
              <Text style={styles.progressLabel}>
                <Text style={styles.progressStrong}>{doneCount}</Text> of {totalCount} done
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
          </View>
        ) : null}

        <SectionLabel>Routines</SectionLabel>
        {data.routines.length === 0 ? (
          <Text style={styles.sectionEmpty}>No routines for today.</Text>
        ) : (
          data.routines.map((routine, index) => (
            <View key={routine.id}>
              {index > 0 ? <View style={styles.hairline} /> : null}
              <View style={ui.row}>
                <CheckCircle
                  checked={routine.isDone}
                  label={routine.isDone ? `Mark ${routine.title} not done` : `Mark ${routine.title} done`}
                  onPress={() => {
                    haptic();
                    toggleRoutine.mutate(routine.id);
                  }}
                />
                <View style={styles.rowText}>
                  <Text style={routine.isDone ? type.rowTitleDone : type.rowTitle}>{routine.title}</Text>
                  <Text style={styles.rowMeta}>
                    {FREQUENCY_LABEL[routine.frequency] ?? routine.frequency}
                    {routine.description ? ` · ${routine.description}` : ''}
                  </Text>
                </View>
              </View>
            </View>
          ))
        )}

        <SectionLabel>One-offs</SectionLabel>
        {data.tasks.length === 0 ? (
          <Text style={styles.sectionEmpty}>{t('today.nothing', { defaultValue: 'Nothing to do.' })}</Text>
        ) : (
          data.tasks.map((task, index) => {
            const due = dueLabel(task.dueDate);
            return (
              <View key={task.id}>
                {index > 0 ? <View style={styles.hairline} /> : null}
                <View style={ui.row}>
                  <CheckCircle
                    checked={task.status === 'done'}
                    label={task.status === 'done' ? `Mark ${task.title} not done` : `Mark ${task.title} done`}
                    onPress={() => {
                      haptic();
                      toggleTask.mutate(task.id);
                    }}
                  />
                  <Pressable
                    style={styles.rowText}
                    onPress={() => router.push(`/tasks/${task.id}`)}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${task.title}`}
                  >
                    <Text style={task.status === 'done' ? type.rowTitleDone : type.rowTitle}>
                      {task.title}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {[due, task.note ? task.note : null].filter(Boolean).join(' · ') || 'One-off'}
                    </Text>
                  </Pressable>
                  <Ionicons name="chevron-forward" size={16} color={colors.textDisabled} />
                </View>
              </View>
            );
          })
        )}

        <InlineAddRow
          placeholder={t('today.addTask', { defaultValue: 'Add a task' })}
          accessibilityLabel="Add a one-off task"
          onAdd={(title) => addTask.mutateAsync({ title, dueDate: date })}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.page, paddingBottom: spacing.xxl },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.backgroundAlt,
    borderWidth: hairline,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...type.button, color: colors.ink },
  callout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: colors.warningBg,
    borderWidth: hairline,
    borderColor: colors.accentSoft,
    borderRadius: radius.xs,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: spacing.md,
    minHeight: 44,
  },
  calloutText: { ...type.body, flex: 1, fontSize: 13.5, lineHeight: 19, color: colors.ink },
  progressBlock: { marginTop: spacing.xs, marginBottom: spacing.sm },
  progressTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 7 },
  progressLabel: { ...type.meta, color: colors.textSecondary },
  progressStrong: { color: colors.ink, fontFamily: fonts.sansSemiBold },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.backgroundAlt,
    overflow: 'hidden',
  },
  progressFill: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
  rowText: { flex: 1, minWidth: 0, gap: 2, justifyContent: 'center' },
  rowMeta: { ...type.meta, color: colors.textTertiary },
  hairline: { height: hairline, backgroundColor: colors.borderSubtle, marginLeft: 34 },
  sectionEmpty: { ...type.body, color: colors.textTertiary, paddingVertical: spacing.md },
});
