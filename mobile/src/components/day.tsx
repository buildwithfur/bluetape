import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dayAndDate } from '../dates';
import { clockParts, type WorkItem } from '../day';
import { RowWords } from './LinkedWords';
import { useScheduleText } from '../schedule';
import { noteSummary } from '../text';
import { colors, fonts, hairline, spacing, type } from '../theme';
import { LitView, type Lit } from './Lit';
import { NOBODY_TAPE, PLAIN_TAPE, type Person } from './people';
import { Tape } from './Tape';
import { CheckCircle, ui } from './ui';

function useToggle(item: WorkItem, onToggle: (item: WorkItem) => void) {
  const { t } = useTranslation();
  return {
    checked: item.done,
    label: t(item.done ? 'today.markNotDone' : 'today.markDone', { title: item.title }),
    onPress: () => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      onToggle(item);
    },
  };
}

/** When the work is late, or how it repeats. */
function useTiming(day: string) {
  const { t, i18n } = useTranslation();
  const scheduleText = useScheduleText();
  return (item: WorkItem): string | null => {
    if (item.schedule) return scheduleText(item.schedule);
    if (!item.dueDate || item.dueDate >= day) return null;
    return t('task.due', { date: dayAndDate(item.dueDate, i18n.language) });
  };
}

export function ClockTime({ time, done = false }: { time: string; done?: boolean }) {
  const { i18n } = useTranslation();
  const { clock, half } = clockParts(time, i18n.language);
  return (
    <Text style={[styles.time, done && { color: colors.textSecondary }]}>
      {clock}
      <Text style={styles.half}>{half}</Text>
    </Text>
  );
}

/** One line of a day's list. */
export function DayRow({
  item,
  day,
  lit,
  onToggle,
  onOpen,
}: {
  item: WorkItem;
  day: string;
  lit?: Lit;
  onToggle: (item: WorkItem) => void;
  onOpen: (item: WorkItem) => void;
}) {
  const timing = useTiming(day)(item);
  const toggle = useToggle(item, onToggle);

  return (
    <LitView lit={lit} style={styles.row}>
      <CheckCircle {...toggle} />
      <Pressable accessibilityRole="button" onPress={() => onOpen(item)} style={styles.open}>
        <View style={ui.rowText}>
          <Text style={[ui.rowTitle, item.done && ui.done]}>
            <RowWords
              source={item.storedTitle}
              color={item.done ? colors.textSecondary : colors.ink}
            />
          </Text>
          {timing ? <Text style={type.meta}>{timing}</Text> : null}
        </View>
        {item.time ? <ClockTime time={item.time} done={item.done} /> : null}
      </Pressable>
    </LitView>
  );
}

/** A person's work under a strip of their tape, which folds it away. */
export function PersonSection({
  person,
  aside,
  folded,
  onFold,
  children,
}: {
  person: Person | null;
  aside: string;
  folded: boolean;
  onFold: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const tape = person?.tape ?? NOBODY_TAPE;
  const name = !person ? t('task.nobody') : person.you ? t('person.me') : person.name;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: !folded }}
        onPress={onFold}
      >
        <Tape color={tape.color} size="label">
          <Text numberOfLines={1} style={[styles.person, { color: tape.on }]}>
            {name}
          </Text>
          <Text style={[styles.aside, { color: tape.on }]}>{aside}</Text>
        </Tape>
      </Pressable>
      {folded ? null : children}
    </View>
  );
}

/** A set time as a strip of the person's tape, torn at the right-hand end. */
export function TapeStrip({
  item,
  day,
  person,
  next = false,
  lit,
  onToggle,
  onOpen,
}: {
  item: WorkItem;
  day: string;
  person?: Person;
  /** The next one to do reaches furthest across the screen. */
  next?: boolean;
  lit?: Lit;
  onToggle: (item: WorkItem) => void;
  onOpen: (item: WorkItem) => void;
}) {
  const timing = useTiming(day)(item);
  const detail = noteSummary(item.note ?? '') || timing;
  const toggle = useToggle(item, onToggle);
  const tape = person?.tape ?? PLAIN_TAPE;
  const { i18n } = useTranslation();
  const time = clockParts(item.time ?? '00:00', i18n.language);
  const text = { color: tape.on };
  return (
    <LitView lit={lit} style={[styles.strip, item.done && styles.stripDone]}>
      <Tape color={tape.color} size={next ? 'strip' : 'short'}>
        <Pressable accessibilityRole="button" onPress={() => onOpen(item)} style={styles.stripOpen}>
          <Text style={[styles.stripTime, text]}>
            {time.clock}
            <Text style={styles.stripHalf}>{time.half}</Text>
          </Text>
          <View style={ui.rowText}>
            <Text style={[styles.stripTitle, text, item.done && styles.struck]}>
              <RowWords source={item.storedTitle} color={tape.on} />
            </Text>
            {detail ? (
              <Text numberOfLines={2} style={[styles.stripDetail, text]}>
                {detail}
              </Text>
            ) : null}
          </View>
        </Pressable>
        <CheckCircle {...toggle} color={tape.on} ring={tape.on} tick={tape.color} />
      </Tape>
    </LitView>
  );
}

const styles = StyleSheet.create({
  time: { fontFamily: fonts.display, fontSize: 19, lineHeight: 24, color: colors.ink },
  half: { fontFamily: fonts.sansMedium, fontSize: 13 },
  row: {
    minHeight: 56,
    paddingHorizontal: spacing.page,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  open: {
    flex: 1,
    minHeight: 55,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  person: { flex: 1, fontFamily: fonts.display, fontSize: 21, lineHeight: 27 },
  aside: { fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 20 },
  strip: { paddingVertical: 4 },
  stripDone: { opacity: 0.55 },
  stripOpen: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stripTime: { width: 80, fontFamily: fonts.display, fontSize: 26, lineHeight: 30, letterSpacing: -0.5 },
  stripHalf: { fontFamily: fonts.sansSemiBold, fontSize: 14, letterSpacing: 0 },
  stripTitle: { fontFamily: fonts.sansBold, fontSize: 18, lineHeight: 22 },
  stripDetail: { fontFamily: fonts.sansMedium, fontSize: 14, lineHeight: 19 },
  struck: { textDecorationLine: 'line-through' },
});
