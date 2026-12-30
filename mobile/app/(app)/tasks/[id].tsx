import type { SyncResponse } from '@bluetape/core/contracts';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../../src/components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { alarmSteps } from '../../../src/alarm';
import {
  useMembers,
  usePauseRoutine,
  useRemoveWork,
  useSync,
  useToggleWork,
  useWorkAlarm,
  useWorkItem,
} from '../../../src/api';
import { WeekdayCircles } from '../../../src/components/Choices';
import { DetailBar } from '../../../src/components/DetailBar';
import { FormError, PillButton, SmallButton } from '../../../src/components/form';
import { LinkCards } from '../../../src/components/LinkCards';
import { NoteText } from '../../../src/components/NoteText';
import { NOBODY_TAPE, RollAvatar, toPeople } from '../../../src/components/people';
import { ReadingButton, ReadingMenu } from '../../../src/components/ReadingLanguage';
import { ActionRow, DeleteRow, Rows, SwitchRow, ValueRow } from '../../../src/components/rows';
import { StateView, ui } from '../../../src/components/ui';
import {
  dayAndDate,
  formatTimeInSingapore,
  shortDate,
  todayInSingapore,
} from '../../../src/dates';
import { clockParts, dayItems, scheduleDays, workKey, type WorkKind } from '../../../src/day';
import { useOnPhone } from '../../../src/onPhone/OnPhone';
import { useReadTask } from '../../../src/reading';
import { noteMessage, shareText } from '../../../src/share';
import { useScheduleText } from '../../../src/schedule';
import { colors, fonts, radius, spacing, type } from '../../../src/theme';

type LoadedWork = NonNullable<ReturnType<typeof useWorkItem>['data']>;

export default function TaskScreen() {
  const { id, kind, day = todayInSingapore() } = useLocalSearchParams<{
    id: string;
    kind: WorkKind;
    day?: string;
  }>();
  const sync = useSync(day);
  const work = useWorkItem(kind, id);

  if (!work.data || !sync.data) {
    return (
      <SafeAreaView edges={['top']} style={ui.screen}>
        <DetailBar />
        <StateView
          kind={work.isError || sync.isError ? 'error' : 'loading'}
          onRetry={() => void Promise.all([work.refetch(), sync.refetch()])}
        />
      </SafeAreaView>
    );
  }
  return <TaskDetail work={work.data} sync={sync.data} day={day} />;
}

function TaskDetail({ work, sync, day }: { work: LoadedWork; sync: SyncResponse; day: string }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const onPhone = useOnPhone();
  const { task, createdBy } = work;
  const { item, language } = useReadTask(work.item);
  const { id, kind } = item;
  const members = useMembers(sync.family.id);
  const toggleWork = useToggleWork();
  const pause = usePauseRoutine();
  const remove = useRemoveWork();
  const scheduleText = useScheduleText();
  const [error, setError] = useState<string | null>(null);

  const spoken = (time: string) => {
    const { clock, half } = clockParts(time, i18n.language);
    return `${clock}${half}`;
  };

  const people = toPeople(members.data ?? []);
  const nameOf = (userId: string | null) => {
    const person = people.find((row) => row.userId === userId);
    return person?.you ? t('family.you') : person?.name;
  };
  const person = people.find((row) => row.userId === item.assigneeId);
  const runsHousehold = sync.role !== 'user';
  const canDelete = runsHousehold || (kind === 'task' && createdBy === sync.profile.userId);
  const weekdays = item.schedule ? scheduleDays(item.schedule) : null;
  const paused = pause.isPending ? pause.variables.paused : item.paused;

  // A repeat is ticked for one day, and only on a day it falls on.
  const onDay = dayItems(sync).find((row) => row.key === workKey(kind, id));
  const done = onDay?.done ?? item.done;
  const canTick = kind === 'task' || Boolean(onDay);

  const details = [
    onPhone ? null : (nameOf(item.assigneeId) ?? t('task.nobody')),
    item.schedule && !weekdays ? scheduleText(item.schedule) : null,
    item.dueDate ? dayAndDate(item.dueDate, i18n.language) : null,
    item.time ? spoken(item.time) : t('today.anyTime'),
  ]
    .filter(Boolean)
    .join(' · ');
  const added = [
    onPhone ? null : nameOf(createdBy),
    task ? shortDate(todayInSingapore(new Date(task.createdAt)), i18n.language) : null,
  ]
    .filter(Boolean)
    .join(', ');

  const reminds = item.reminder !== null && item.time !== null && item.assigneeId !== null;
  const alarm = useWorkAlarm(kind, id, item.dueDate ?? day, reminds && !paused).data;
  const alarmNow = () => {
    if (!alarm) return '';
    const last = alarmSteps(alarm).at(-1)!;
    if (last.kind !== 'added') {
      return `${t(`alarm.step.${last.kind}`)} ${spoken(formatTimeInSingapore(last.at))}`;
    }
    return alarm.kind === 'alarm' ? t(`alarm.phone.${alarm.phone}`) : '';
  };

  const fail = { onError: () => setError(t('task.saveFailed')) };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <DetailBar
        right={
          <>
            <ReadingButton language={language} />
            {runsHousehold ? (
              <SmallButton
                label={t('action.edit')}
                onPress={() => router.push({ pathname: '/tasks/edit', params: { id, kind } })}
              />
            ) : null}
          </>
        }
      />

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.head}>
          {onPhone ? null : (
            <RollAvatar
              label={person?.name ?? '?'}
              tape={person?.tape ?? NOBODY_TAPE}
              waiting={person?.waiting}
              size={52}
            />
          )}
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
        <LinkCards
          written={[work.item.storedTitle, work.item.note]}
          read={[item.storedTitle, item.note]}
          also={work.pageId ? `page:${work.pageId}` : null}
        />

        <Rows>
          {kind === 'routine' && runsHousehold ? (
            <SwitchRow
              label={t('task.paused')}
              value={paused}
              onChange={(value) => {
                setError(null);
                pause.mutate({ id, paused: value }, fail);
              }}
            />
          ) : null}
          {reminds ? (
            <ValueRow
              label={t(
                item.reminder === 'notification' || alarm?.kind === 'notification'
                  ? 'alarm.notification'
                  : 'alarm.alarm',
              )}
              value={alarmNow()}
              onPress={alarm ? () => router.push(`/alarms/${alarm.id}`) : undefined}
            />
          ) : null}
          {added ? (
            <ValueRow label={t(onPhone ? 'task.added' : 'task.addedBy')} value={added} />
          ) : null}
          <ActionRow label={t('action.share')} icon="share" onPress={() => shareText(item.title, noteMessage(item.note ?? ''))} />
          {canDelete ? (
            <DeleteRow
              question={t(kind === 'routine' ? 'task.deleteRepeatConfirm' : 'task.deleteConfirm', {
                title: item.title,
              })}
              busy={remove.isPending}
              onDelete={() =>
                remove.mutate({ id, kind }, { ...fail, onSuccess: () => router.back() })
              }
            />
          ) : null}
        </Rows>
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
      <ReadingMenu language={language} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 20, paddingHorizontal: spacing.page, paddingBottom: spacing.page },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  title: { ...type.largeTitle, fontSize: 28, lineHeight: 32, letterSpacing: -0.56 },
  details: { ...type.meta, fontSize: 15, lineHeight: 21 },
  dim: { opacity: 0.4 },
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
