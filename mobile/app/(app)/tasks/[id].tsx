import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useMembers,
  usePauseRoutine,
  useRemoveWork,
  useSync,
  useToggleWork,
  useWorkItem,
} from '../../../src/api';
import { WeekdayCircles } from '../../../src/components/Choices';
import { FormError, PillButton } from '../../../src/components/form';
import { NoteText } from '../../../src/components/NoteText';
import { PLAIN_TAPE, RollAvatar, toPeople } from '../../../src/components/people';
import { RoundButton, StateView, ui } from '../../../src/components/ui';
import {
  dayAndDate,
  formatTimeInSingapore,
  shortDate,
  todayInSingapore,
} from '../../../src/dates';
import { clockParts, dayItems, scheduleDays, workKey, type WorkKind } from '../../../src/day';
import { useScheduleText } from '../../../src/schedule';
import { colors, fonts, hairline, radius, spacing, type } from '../../../src/theme';

const spoken = (time: string) => {
  const { clock, half } = clockParts(time);
  return `${clock} ${half}`;
};

export default function TaskScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string; kind: WorkKind; day?: string }>();
  const { id, kind } = params;
  const day = params.day ?? todayInSingapore();
  const sync = useSync(day);
  const members = useMembers(sync.data?.family.id);
  const work = useWorkItem(kind, id);
  const toggleWork = useToggleWork();
  const pause = usePauseRoutine();
  const remove = useRemoveWork();
  const scheduleText = useScheduleText();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!work.data || !sync.data) {
    return (
      <SafeAreaView edges={['top']} style={ui.screen}>
        <View style={styles.bar}>
          <RoundButton icon="back" label={t('action.back')} onPress={() => router.back()} />
        </View>
        <StateView
          kind={work.isError || sync.isError ? 'error' : 'loading'}
          onRetry={() => void Promise.all([work.refetch(), sync.refetch()])}
        />
      </SafeAreaView>
    );
  }

  const { item, task, createdBy } = work.data;
  const people = toPeople(members.data ?? []);
  const nameOf = (userId: string | null) => {
    const person = people.find((row) => row.userId === userId);
    return person?.you ? t('family.you') : person?.name;
  };
  const person = people.find((row) => row.userId === item.assigneeId);
  const runsHousehold = sync.data.role !== 'user';
  const canDelete = runsHousehold || (kind === 'task' && createdBy === sync.data.profile.userId);
  const weekdays = item.schedule ? scheduleDays(item.schedule) : null;
  const paused = pause.isPending ? pause.variables.paused : item.paused;

  // A repeat is ticked for one day, and only on a day it falls on.
  const onDay = dayItems(sync.data).find((row) => row.key === workKey(kind, id));
  const done = onDay?.done ?? item.done;
  const canTick = kind === 'task' || Boolean(onDay);

  const details = [
    nameOf(item.assigneeId) ?? t('task.anyone'),
    item.schedule && !weekdays ? scheduleText(item.schedule) : null,
    item.dueDate ? dayAndDate(item.dueDate, i18n.language) : null,
    item.time ? spoken(item.time) : t('today.anyTime'),
  ]
    .filter(Boolean)
    .join(' · ');
  const addedBy = [
    nameOf(createdBy),
    task ? shortDate(todayInSingapore(new Date(task.createdAt)), i18n.language) : null,
  ]
    .filter(Boolean)
    .join(', ');

  const fail = { onError: () => setError(t('task.saveFailed')) };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <View style={styles.bar}>
        <RoundButton icon="back" label={t('action.back')} onPress={() => router.back()} />
        {runsHousehold ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/tasks/edit', params: { id, kind } })}
            style={styles.edit}
          >
            <Text style={styles.editText}>{t('action.edit')}</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.head}>
          <RollAvatar label={person?.name ?? '•'} tape={person?.tape ?? PLAIN_TAPE} size={52} />
          <View style={ui.rowText}>
            <Text accessibilityRole="header" style={styles.title}>
              {item.title}
            </Text>
            <Text style={styles.details}>{details}</Text>
          </View>
        </View>

        {weekdays ? (
          <View style={paused && styles.dim}>
            <WeekdayCircles days={weekdays} tape={person?.tape} size={42} />
          </View>
        ) : null}

        {item.note ? <NoteText source={item.note} /> : null}

        <View style={styles.rows}>
          {kind === 'routine' && runsHousehold ? (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>{t('task.paused')}</Text>
              <Switch
                accessibilityLabel={t('task.paused')}
                value={paused}
                onValueChange={(value) => {
                  setError(null);
                  pause.mutate({ id, paused: value }, fail);
                }}
                trackColor={{ false: colors.outline, true: colors.accent }}
                thumbColor={colors.background}
              />
            </View>
          ) : null}
          {addedBy ? (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>{t('task.addedBy')}</Text>
              <Text style={styles.rowValue}>{addedBy}</Text>
            </View>
          ) : null}
          {canDelete && !asking ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setAsking(true)}
              style={[styles.row, styles.lastRow]}
            >
              <Text style={[styles.rowLabel, { color: colors.errorText }]}>
                {t('action.delete')}
              </Text>
            </Pressable>
          ) : null}
          {asking ? (
            <View style={styles.asking}>
              <Text style={styles.rowLabel}>
                {t(kind === 'routine' ? 'task.deleteRepeatConfirm' : 'task.deleteConfirm', {
                  title: item.title,
                })}
              </Text>
              <View style={styles.answers}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setAsking(false)}
                  style={styles.answer}
                >
                  <Text style={styles.answerText}>{t('action.keep')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={remove.isPending}
                  onPress={() =>
                    remove.mutate(
                      { id, kind },
                      { ...fail, onSuccess: () => router.back() },
                    )
                  }
                  style={[styles.answer, styles.delete]}
                >
                  <Text style={[styles.answerText, { color: colors.textOnAccent }]}>
                    {t('action.delete')}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
        <FormError message={error} />
      </ScrollView>

      {canTick ? (
        <View style={styles.footer}>
          {done ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('today.markNotDone', { title: item.title })}
              onPress={() => toggleWork.mutate({ kind, id, day }, fail)}
              style={styles.done}
            >
              <Text style={styles.doneText}>
                {task?.completedAt
                  ? t('task.doneAt', { time: spoken(formatTimeInSingapore(task.completedAt)) })
                  : t('today.done')}
              </Text>
            </Pressable>
          ) : (
            <PillButton
              tone="accent"
              label={t('task.markDone')}
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                toggleWork.mutate({ kind, id, day }, fail);
              }}
            />
          )}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.page,
    paddingTop: 12,
    paddingBottom: 14,
  },
  edit: {
    height: 44,
    paddingHorizontal: spacing.page,
    borderRadius: radius.full,
    backgroundColor: colors.backgroundAlt,
    justifyContent: 'center',
  },
  editText: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.ink },
  content: { gap: 20, paddingHorizontal: spacing.page, paddingBottom: spacing.page },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  title: { ...type.largeTitle, fontSize: 28, lineHeight: 32, letterSpacing: -0.56 },
  details: { ...type.meta, fontSize: 15, lineHeight: 21 },
  dim: { opacity: 0.4 },
  rows: { borderTopWidth: hairline, borderTopColor: colors.border },
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  lastRow: { borderBottomWidth: 0 },
  rowLabel: { fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 23, color: colors.ink },
  rowValue: {
    flexShrink: 1,
    fontFamily: fonts.sansMedium,
    fontSize: 17,
    lineHeight: 23,
    color: colors.textSecondary,
  },
  asking: { gap: 10, paddingTop: 14 },
  answers: { flexDirection: 'row', gap: 10 },
  answer: {
    flex: 1,
    minHeight: 50,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  delete: { borderColor: colors.errorText, backgroundColor: colors.errorText },
  answerText: { fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 22, color: colors.ink },
  footer: { paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
  done: {
    minHeight: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.border,
  },
  doneText: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 24, color: colors.ink },
});
