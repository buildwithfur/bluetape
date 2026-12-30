import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { TextInput } from './TextInput';
import { Text } from './Text';
import type { FamilyMember } from '@bluetape/core/contracts';
import type { Reminder } from '@bluetape/core/contracts/today';
import type { Schedule } from '@bluetape/core/schedule';
import { useSaveWork } from '../api';
import {
  dayAndDate,
  dayOfMonth,
  formatTimeInSingapore,
  todayInSingapore,
  weekdayOf,
} from '../dates';
import { nextDay, scheduleDays, shiftTime, type WorkItem } from '../day';
import { useDayView } from '../dayView';
import { useLinkedText } from '../linkedText';
import { useOnPhone } from '../onPhone/OnPhone';
import { useScheduleText } from '../schedule';
import { colors, fonts, spacing } from '../theme';
import { MonthCalendar } from './Calendar';
import { Choices, Group, StepRow, TimeSteps, WeekdayCircles } from './Choices';
import { FormError, ModalHeader, PillButton } from './form';
import { LinkPicker } from './LinkPicker';
import { LineIcon } from './LineIcon';
import { NameLine, useNewPerson } from './NameLine';
import { NOBODY_TAPE, othersFirst, PLAIN_TAPE, RollAvatar, toPeople } from './people';
import { PersonName } from './PersonName';
import { Rows, SwitchRow, ValueRow } from './rows';
import { ui } from './ui';
import { KeyboardScreen } from './KeyboardScreen';
import { FormScroll } from './FormScroll';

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
  familyId,
  members,
  runsFamily,
  day,
  assigneeId: firstAssignee,
}: {
  item?: WorkItem;
  familyId: string;
  members: FamilyMember[];
  /** Owners and admins set repeats, and add people. */
  runsFamily: boolean;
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
  const onPhone = useOnPhone();

  const title = useLinkedText(item?.storedTitle ?? '', 200);
  const note = useLinkedText(item?.note ?? '', 4000);
  const [assigneeId, setAssigneeId] = useState(item ? item.assigneeId : firstAssignee);
  const [repeat, setRepeat] = useState<Repeat>(repeatOf(item?.schedule ?? null));
  const [date, setDate] = useState(item ? item.dueDate : day);
  const [weekdays, setWeekdays] = useState(
    (item?.schedule && scheduleDays(item.schedule)) ?? [weekdayOf(day)],
  );
  const [monthDay, setMonthDay] = useState(item?.schedule?.dayOfMonth ?? dayOfMonth(day));
  const [timed, setTimed] = useState(Boolean(item?.time));
  const [time, setTime] = useState(() => item?.time ?? nextHour());
  const [remind, setRemind] = useState<Exclude<Reminder, 'urgent'> | 'none'>(
    item?.reminder === 'urgent' ? 'alarm' : (item?.reminder ?? 'none'),
  );
  const [urgent, setUrgent] = useState(item?.reminder === 'urgent');
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const newPerson = useNewPerson(familyId, members);
  const { width } = useWindowDimensions();

  const people = othersFirst(toPeople(members));
  const assignee = people.find((person) => person.userId === assigneeId);
  const tape = assignee?.tape ?? PLAIN_TAPE;
  // Your own alarms ring at any hour anyway, and only admins may break into someone else's.
  const canBeUrgent = runsFamily && Boolean(assignee) && !assignee?.you && !assignee?.alwaysRings;
  const reminder =
    onPhone || !timed || !assignee || remind === 'none'
      ? null
      : remind === 'alarm' && urgent && canBeUrgent
        ? 'urgent'
        : remind;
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

  const pick = (userId: string | null) => {
    setAssigneeId(userId);
    setAdding(false);
  };
  /** Picks the person whose name was typed. Null when they could not be added. */
  const addPerson = async (name?: string) => {
    const added = await newPerson.add(name);
    if (added) pick(added.userId);
    return added;
  };

  const save = async () => {
    if (saveWork.isPending || newPerson.line.busy) return;
    setError(null);
    // A name that was typed but not added yet is who the work is for.
    const naming = adding && newPerson.hasName();
    const added = naming ? await addPerson() : null;
    if (naming && !added) return;
    try {
      const saved = await saveWork.mutateAsync({
        existing: item,
        input: {
          title: title.stored(),
          note: note.stored() || null,
          assigneeId: added ? added.userId : assigneeId,
          timeOfDay: timed ? time : null,
          reminder,
          dueDate: date,
          schedule,
        },
      });
      const lands = nextDay(saved, today);
      view.land([saved.key], lands === today ? null : lands);
      router.dismissTo('/');
    } catch {
      setError(t('task.saveFailed'));
    }
  };

  // While something is being looked up, only its field and the matches show.
  const asking = title.asking || note.asking;
  const who = [
    ...people.map((person) => ({
      ...person,
      name: person.you ? t('person.me') : person.name,
      label: person.name,
    })),
    { userId: null, name: t('task.nobody'), label: '?', tape: NOBODY_TAPE, waiting: false },
  ];
  const across = who.length + (runsFamily ? 1 : 0) === 5 ? 5 : 4;
  const cell = {
    width: Math.floor((width - 2 * spacing.page - (across - 1) * spacing.sm) / across),
  };

  return (
    <KeyboardScreen>
      <ModalHeader title={t(item ? 'task.edit' : 'task.add')} onClose={() => router.back()} />

      <FormScroll contentStyle={styles.form}>
        {note.asking ? null : (
          <Group label={t('task.title')}>
            <TextInput
              {...title.input}
              accessibilityLabel={t('task.title')}
              autoFocus={!item && !note.text}
              returnKeyType="done"
              style={[ui.input, styles.name]}
            />
            <LinkPicker field={title} />
          </Group>
        )}

        {asking ? null : (
          <>
            {onPhone ? null : (
              <Group label={t('task.who')}>
                <View style={styles.people}>
                  {who.map((person) => {
                    const selected = person.userId === assigneeId;
                    return (
                      <Pressable
                        key={person.userId ?? 'nobody'}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={person.name}
                        onPress={() => pick(person.userId)}
                        style={[styles.person, cell, selected && styles.personSelected]}
                      >
                        <RollAvatar
                          label={person.label}
                          tape={person.tape}
                          waiting={person.waiting}
                          size={42}
                        />
                        <PersonName name={person.name} shrink style={styles.personName} />
                      </Pressable>
                    );
                  })}
                  {runsFamily ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('family.add')}
                      accessibilityState={{ expanded: adding }}
                      onPress={() => {
                        newPerson.clear();
                        setAdding(!adding);
                      }}
                      style={[styles.person, cell]}
                    >
                      <View style={styles.plus}>
                        <LineIcon name="add" />
                      </View>
                      <PersonName name={t('action.add')} shrink style={styles.personName} />
                    </Pressable>
                  ) : null}
                </View>
                {adding ? (
                  <NameLine
                    {...newPerson.line}
                    action={t('action.add')}
                    autoFocus
                    onSubmit={(name) => void addPerson(name)}
                  />
                ) : null}
              </Group>
            )}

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
              {runsFamily ? (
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
                <TimeSteps time={time} onChange={setTime} />
              ) : null}
            </Group>

            {timed && assignee && !onPhone ? (
              <Group label={t('alarm.reminder')}>
                <Choices
                  value={remind}
                  onChange={setRemind}
                  options={[
                    { value: 'none', label: t('alarm.none') },
                    { value: 'notification', label: t('alarm.notification') },
                    { value: 'alarm', label: t('alarm.alarm') },
                  ]}
                />
                {remind !== 'alarm' ? null : !assignee.you && !assignee.canRing ? (
                  <View style={styles.off}>
                    <LineIcon name="alert" size={20} />
                    <Text style={styles.offText}>{t('alarm.offFor', { name: assignee.name })}</Text>
                  </View>
                ) : canBeUrgent ? (
                  <Rows>
                    <SwitchRow
                      label={t('alarm.ringInQuiet')}
                      value={urgent}
                      onChange={setUrgent}
                    />
                  </Rows>
                ) : assignee.alwaysRings ? (
                  <Rows>
                    <ValueRow label={t('alarm.always')} value={t('alarm.on')} />
                  </Rows>
                ) : null}
              </Group>
            ) : null}
          </>
        )}

        {title.asking ? null : (
          <Group label={t('task.note')}>
            <TextInput
              {...note.input}
              accessibilityLabel={t('task.note')}
              multiline
              textAlignVertical="top"
              style={[ui.input, styles.note]}
            />
            <LinkPicker field={note} />
          </Group>
        )}
      </FormScroll>

      {asking ? null : (
        <View style={styles.footer}>
          <FormError message={error} />
          <PillButton
            tone="accent"
            label={t(item ? 'action.save' : 'action.add')}
            busy={saveWork.isPending || newPerson.line.busy}
            disabled={!title.text.trim()}
            onPress={() => void save()}
          />
        </View>
      )}
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 18, paddingHorizontal: spacing.page, paddingVertical: 12 },
  name: { minHeight: 54, fontFamily: fonts.sansSemiBold, fontSize: 18 },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  person: {
    minHeight: 84,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.border,
    // From the top, so that the rolls line up when some names are taller.
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
    paddingVertical: 8,
  },
  plus: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.backgroundAlt,
  },
  personSelected: { borderColor: colors.ink },
  personName: {
    alignSelf: 'stretch',
    fontFamily: fonts.sansSemiBold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.ink,
    textAlign: 'center',
  },
  weekdays: { marginTop: 4 },
  off: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: 4 },
  offText: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 16, lineHeight: 22, color: colors.ink },
  monthDay: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, color: colors.ink },
  note: { minHeight: 94, paddingVertical: 12, fontSize: 16, lineHeight: 22 },
  footer: { gap: spacing.sm, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
