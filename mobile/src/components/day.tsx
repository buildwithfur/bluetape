import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { dayAndDate } from '../dates';
import { clockParts, type WorkItem } from '../day';
import { useLargeText } from '../largeText';
import { useOnPhone } from '../onPhone/OnPhone';
import { useScheduleText } from '../schedule';
import { noteSummary } from '../text';
import { colors, fonts, hairline, spacing, type } from '../theme';
import { LineIcon } from './LineIcon';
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

/** What matters most about the work: that it is late, its note, or how it repeats. */
function useDetail(day: string) {
  const { t, i18n } = useTranslation();
  const scheduleText = useScheduleText();
  return (item: WorkItem): string | null => {
    if (item.dueDate && item.dueDate < day) {
      return t('task.due', { date: dayAndDate(item.dueDate, i18n.language) });
    }
    return noteSummary(item.note ?? '') || (item.schedule ? scheduleText(item.schedule) : null);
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

/** Says that it rings out loud. */
function RingsIcon({ item, color }: { item: WorkItem; color?: string }) {
  const { t } = useTranslation();
  if (!item.time || !item.reminder || item.reminder === 'notification') return null;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t('alarm.alarm')}>
      <LineIcon name="alarm" size={18} color={color} />
    </View>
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
  const detail = useDetail(day)(item);
  const toggle = useToggle(item, onToggle);
  const large = useLargeText();

  return (
    <LitView lit={lit} style={styles.row}>
      <CheckCircle {...toggle} />
      <Pressable accessibilityRole="button" onPress={() => onOpen(item)}
        style={[styles.open, large && styles.stacked]}
      >
        <View style={large ? null : ui.rowText}>
          <Text style={[ui.rowTitle, item.done && ui.done]}>
            {item.title}
          </Text>
          {detail ? (
            <Text numberOfLines={1} style={type.meta}>
              {detail}
            </Text>
          ) : null}
        </View>
        <RingsIcon item={item} />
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
  onTalk,
  children,
}: {
  person: Person | null;
  aside: string;
  folded: boolean;
  onFold: () => void;
  /** Set for someone who can be talked to live. */
  onTalk?: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const tape = person?.tape ?? NOBODY_TAPE;
  const onPhone = useOnPhone();
  const name = !person
    ? t('task.nobody')
    : onPhone
      ? t('today.toDo')
      : person.you
        ? t('person.me')
        : person.name;
  return (
    <View>
      <Tape color={tape.color} size="label">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: !folded }}
          onPress={onFold}
          hitSlop={{ top: 8, bottom: 8, left: spacing.page }}
          style={styles.fold}
        >
          <Text numberOfLines={1} style={[styles.person, { color: tape.on }]}>
            {name}
          </Text>
          <Text maxFontSizeMultiplier={1.4} style={[styles.aside, { color: tape.on }]}>
            {person?.waiting ? `${t('family.notJoined')} · ${aside}` : aside}
          </Text>
        </Pressable>
        {onTalk ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('talk.to', { name })}
            onPress={onTalk}
            hitSlop={{ top: 8, bottom: 8, right: spacing.page }}
            style={styles.talk}
          >
            <LineIcon name="microphone" color={tape.on} />
          </Pressable>
        ) : null}
      </Tape>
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
  const detail = useDetail(day)(item);
  const toggle = useToggle(item, onToggle);
  const tape = person?.tape ?? PLAIN_TAPE;
  const large = useLargeText();
  const { i18n } = useTranslation();
  const time = clockParts(item.time ?? '00:00', i18n.language);
  const text = { color: tape.on };
  return (
    <LitView lit={lit} style={[styles.strip, item.done && styles.stripDone]}>
      <Tape color={tape.color} size={next ? 'strip' : 'short'}>
        <Pressable accessibilityRole="button" onPress={() => onOpen(item)}
          style={[styles.stripOpen, large && styles.stacked]}
        >
          <Text style={[styles.stripTime, large && styles.stripTimeAlone, text]}>
            {time.clock}
            <Text style={styles.stripHalf}>{time.half}</Text>
          </Text>
          <View style={large ? null : ui.rowText}>
            <Text style={[styles.stripTitle, text, item.done && styles.struck]}>
              {item.title}
            </Text>
            {detail ? (
              <Text numberOfLines={2} style={[styles.stripDetail, text]}>
                {detail}
              </Text>
            ) : null}
          </View>
          <RingsIcon item={item} color={tape.on} />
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
  /** The time on a line of its own. */
  stacked: { flexDirection: 'column', alignItems: 'stretch', justifyContent: 'center', gap: 0 },
  fold: { flex: 1, minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  talk: { width: 44, height: 30, alignItems: 'center', justifyContent: 'center' },
  person: { flex: 1, fontFamily: fonts.display, fontSize: 21, lineHeight: 27 },
  aside: { fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 20 },
  strip: { paddingVertical: 4 },
  stripDone: { opacity: 0.55 },
  stripOpen: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stripTime: { width: 80, fontFamily: fonts.display, fontSize: 26, lineHeight: 30, letterSpacing: -0.5 },
  stripTimeAlone: { width: 'auto' },
  stripHalf: { fontFamily: fonts.sansSemiBold, fontSize: 14, letterSpacing: 0 },
  stripTitle: { fontFamily: fonts.sansBold, fontSize: 18, lineHeight: 22 },
  stripDetail: { fontFamily: fonts.sansMedium, fontSize: 14, lineHeight: 19 },
  struck: { textDecorationLine: 'line-through' },
});
