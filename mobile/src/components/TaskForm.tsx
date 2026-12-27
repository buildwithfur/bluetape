import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Schedule } from '@bluetape/core/schedule';
import { useSaveWork } from '../api';
import { dayAndDate, dayOfMonth, formatTimeInSingapore, todayInSingapore, weekdayOf } from '../dates';
import { clockParts, nextDay, scheduleDays, shiftTime, type WorkItem } from '../day';
import { useDayView } from '../dayView';
import { useScheduleText } from '../schedule';
import { colors, fonts, spacing, type } from '../theme';
import { MonthCalendar } from './Calendar';
import { Choices, Group, StepRow, WeekdayCircles } from './Choices';
import { FormError, PillButton } from './form';
import { PLAIN_TAPE, RollAvatar, type Person } from './people';
import { RoundButton, ui } from './ui';

type Repeat = 'once' | 'daily' | 'weekly' | 'monthly';

/** The next full hour, as a starting point for the time buttons. */
function nextHour(): string {
  return shiftTime(`${formatTimeInSingapore(Date.now()).slice(0, 2)}:00`, 60);
}

function repeatOf(schedule: Schedule | null): Repeat {
  if (!schedule) return 'once';
  return schedule.frequency === 'weekdays' ? 'weekly' : schedule.frequency;
}

/** Adds work, or changes `item`. Saving shows it on its own day. */
export function TaskForm({
  item,
  people,
  canRepeat,
  day,
  assigneeId: firstAssignee,
}: {
  item?: WorkItem;
  people: Person[];
  canRepeat: boolean;
  /** The day a new task starts on. */
  day: string;
  assigneeId: string | null;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const view = useDayView();
  const saveWork = useSaveWork();
  const scheduleText = useScheduleText();
  const today = todayInSingapore();

  const [title, setTitle] = useState(item?.title ?? '');
  const [note, setNote] = useState(item?.note ?? '');
  const [assigneeId, setAssigneeId] = useState(item ? item.assigneeId : firstAssignee);
  const [repeat, setRepeat] = useState<Repeat>(repeatOf(item?.schedule ?? null));
  const [date, setDate] = useState(item ? item.dueDate : day);
  const [weekdays, setWeekdays] = useState(
    (item?.schedule && scheduleDays(item.schedule)) ?? [weekdayOf(day)],
  );
  const [monthDay, setMonthDay] = useState(item?.schedule?.dayOfMonth ?? dayOfMonth(day));
  const [timed, setTimed] = useState(Boolean(item?.time));
  const [time, setTime] = useState(() => item?.time ?? nextHour());
  const [error, setError] = useState<string | null>(null);

  const tape = people.find((person) => person.userId === assigneeId)?.tape ?? PLAIN_TAPE;
  const clock = clockParts(time);
  const schedule: Schedule | null =
    repeat === 'once'
      ? null
      : {
          frequency: repeat,
          daysOfWeek: repeat === 'weekly' ? weekdays : null,
          dayOfMonth: repeat === 'monthly' ? monthDay : null,
        };

  const toggleWeekday = (weekday: number) => {
    const without = weekdays.filter((other) => other !== weekday);
    if (without.length === weekdays.length) setWeekdays([...weekdays, weekday]);
    else if (without.length > 0) setWeekdays(without);
  };

  const save = async () => {
    if (saveWork.isPending) return;
    setError(null);
    try {
      const saved = await saveWork.mutateAsync({
        existing: item,
        input: {
          title: title.trim(),
          note: note.trim() || null,
          assigneeId,
          timeOfDay: timed ? time : null,
          dueDate: date,
          schedule,
        },
      });
      const lands = nextDay(saved, today);
      view.land(saved.key, lands === today ? null : lands);
      router.dismissTo('/');
    } catch {
      setError(t('task.saveFailed'));
    }
  };

  const who = [
    ...people.map((person) => ({
      ...person,
      name: person.you ? t('person.me') : person.name,
      label: person.name,
    })),
    { userId: null, name: t('task.anyone'), label: '•', tape: PLAIN_TAPE },
  ];

  return (
    <SafeAreaView style={ui.screen}>
      <KeyboardAvoidingView
        style={ui.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>
            {t(item ? 'task.edit' : 'task.add')}
          </Text>
          <RoundButton icon="close" label={t('action.close')} onPress={() => router.back()} />
        </View>

        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <Group label={t('task.title')}>
            <TextInput
              value={title}
              onChangeText={setTitle}
              accessibilityLabel={t('task.title')}
              autoFocus={!item}
              maxLength={200}
              returnKeyType="done"
              style={[ui.input, styles.name]}
            />
          </Group>

          <Group label={t('task.who')}>
            <View style={styles.people}>
              {who.map((person) => {
                const selected = person.userId === assigneeId;
                return (
                  <Pressable
                    key={person.userId ?? 'anyone'}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={person.name}
                    onPress={() => setAssigneeId(person.userId)}
                    style={[
                      styles.person,
                      { flexBasis: who.length === 5 ? '17%' : '22%' },
                      selected && styles.personSelected,
                    ]}
                  >
                    <RollAvatar label={person.label} tape={person.tape} size={42} />
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      style={styles.personName}
                    >
                      {person.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Group>

          <Group
            label={t('task.day')}
            value={
              schedule
                ? repeat === 'weekly'
                  ? scheduleText(schedule)
                  : undefined
                : date
                  ? dayAndDate(date, i18n.language)
                  : undefined
            }
          >
            {canRepeat ? (
              <Choices
                value={repeat}
                onChange={setRepeat}
                options={[
                  { value: 'once', label: t('repeat.once') },
                  { value: 'daily', label: t('repeat.daily') },
                  { value: 'weekly', label: t('repeat.weekly') },
                  { value: 'monthly', label: t('repeat.monthly') },
                ]}
              />
            ) : null}
            {repeat === 'once' ? (
              <MonthCalendar selected={date} today={today} from={today} onPick={setDate} />
            ) : null}
            {repeat === 'weekly' ? (
              <View style={styles.weekdays}>
                <WeekdayCircles days={weekdays} tape={tape} size={44} onToggle={toggleWeekday} />
              </View>
            ) : null}
            {repeat === 'monthly' ? (
              <StepRow
                less={t('repeat.earlierDay')}
                more={t('repeat.laterDay')}
                onLess={() => setMonthDay(Math.max(1, monthDay - 1))}
                onMore={() => setMonthDay(Math.min(31, monthDay + 1))}
              >
                <Text accessibilityLiveRegion="polite" style={styles.monthDay}>
                  {t('repeat.dayNumber', { day: monthDay })}
                </Text>
              </StepRow>
            ) : null}
          </Group>

          <Group label={t('task.time')}>
            <Choices
              value={timed ? 'timed' : 'any'}
              onChange={(value) => setTimed(value === 'timed')}
              options={[
                { value: 'any', label: t('today.anyTime') },
                { value: 'timed', label: t('task.atTime') },
              ]}
            />
            {timed ? (
              <StepRow
                less={t('task.earlier')}
                more={t('task.later')}
                onLess={() => setTime((value) => shiftTime(value, -15))}
                onMore={() => setTime((value) => shiftTime(value, 15))}
              >
                <Text accessibilityLiveRegion="polite" style={styles.time}>
                  {clock.clock}
                  <Text style={styles.half}> {clock.half}</Text>
                </Text>
              </StepRow>
            ) : null}
          </Group>

          <Group label={t('task.note')}>
            <TextInput
              value={note}
              onChangeText={setNote}
              accessibilityLabel={t('task.note')}
              multiline
              maxLength={4000}
              textAlignVertical="top"
              style={[ui.input, styles.note]}
            />
          </Group>
        </ScrollView>

        <View style={styles.footer}>
          <FormError message={error} />
          <PillButton
            tone="accent"
            label={t(item ? 'action.save' : 'action.add')}
            busy={saveWork.isPending}
            disabled={!title.trim()}
            onPress={() => void save()}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.page,
    paddingTop: spacing.md,
  },
  title: { ...type.largeTitle, fontSize: 30, lineHeight: 36 },
  form: { gap: 18, paddingHorizontal: spacing.page, paddingVertical: 12 },
  name: { minHeight: 54, fontFamily: fonts.sansSemiBold, fontSize: 18 },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  person: {
    flexGrow: 1,
    maxWidth: '25%',
    minHeight: 84,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 2,
    paddingVertical: 6,
  },
  personSelected: { borderColor: colors.ink },
  personName: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.ink,
    textAlign: 'center',
  },
  weekdays: { marginTop: 4 },
  monthDay: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, color: colors.ink },
  time: {
    fontFamily: fonts.display,
    fontSize: 46,
    lineHeight: 52,
    letterSpacing: -1.4,
    color: colors.ink,
  },
  half: { fontSize: 20, letterSpacing: 0 },
  note: { minHeight: 94, paddingVertical: 12, fontSize: 16, lineHeight: 22 },
  footer: { gap: spacing.sm, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
