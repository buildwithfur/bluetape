import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { clockParts, shiftTime } from '../day';
import { sampleDay, weekdayInitial, weekdayName, WEEKDAYS } from '../dates';
import { useLargeText } from '../largeText';
import { colors, fonts, radius, spacing } from '../theme';
import type { LineIconName } from './LineIcon';
import { LineIcon } from './LineIcon';
import { PLAIN_TAPE, type Tape } from './people';

/** A named part of a form, with its current value at the right. */
export function Group({
  label,
  value,
  children,
}: {
  label: string;
  value?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.group}>
      <View style={styles.heading}>
        <Text style={styles.label}>{label}</Text>
        {value ? <Text style={[styles.label, styles.value]}>{value}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** One of a few, side by side, or on more lines when the text is very large. */
export function Choices<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  const large = useLargeText();
  return (
    <View style={large ? styles.chips : styles.choices}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[styles.pill, large ? styles.chip : styles.choice, selected && styles.pillSelected]}
          >
            <Text style={[styles.choiceText, selected && { color: colors.textOnAccent }]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The parts of a tab, on one track. */
export function Segments<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View accessibilityRole="tablist" style={styles.segments}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && { backgroundColor: colors.ink }]}
          >
            <Text
              maxFontSizeMultiplier={1.4}
              style={[styles.segmentText, selected && { color: colors.textOnAccent }]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Any number of options, wrapping onto new lines. */
export function Chips<T extends string>({
  options,
  selected,
  onToggle,
}: {
  options: Array<{ value: T; label: string }>;
  selected: readonly T[];
  onToggle: (value: T) => void;
}) {
  return (
    <View style={styles.chips}>
      {options.map(({ value, label }) => {
        const checked = selected.includes(value);
        return (
          <Pressable
            key={value}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            onPress={() => onToggle(value)}
            style={[styles.pill, styles.chip, checked && styles.pillSelected]}
          >
            <Text style={[styles.choiceText, checked && { color: colors.textOnAccent }]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Smaller and larger buttons with the value between them. */
export function StepRow({
  less,
  more,
  onLess,
  onMore,
  children,
}: {
  less: string;
  more: string;
  onLess: () => void;
  onMore: () => void;
  children: ReactNode;
}) {
  const button = (icon: LineIconName, label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.step}
    >
      <LineIcon name={icon} size={24} />
    </Pressable>
  );
  return (
    <View style={styles.stepRow}>
      {button('remove', less, onLess)}
      {children}
      {button('add', more, onMore)}
    </View>
  );
}

/** A time of day, moved by a quarter of an hour at a time. */
export function TimeSteps({ time, onChange }: { time: string; onChange: (time: string) => void }) {
  const { t, i18n } = useTranslation();
  const { clock, half } = clockParts(time, i18n.language);
  return (
    <StepRow
      less={t('task.earlier')}
      more={t('task.later')}
      onLess={() => onChange(shiftTime(time, -15))}
      onMore={() => onChange(shiftTime(time, 15))}
    >
      <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.3} style={styles.time}>
        {clock}
        <Text style={styles.half}>{half}</Text>
      </Text>
    </StepRow>
  );
}

/** The seven weekdays as circles, filled in the person's tape. Pressable with `onToggle`. */
export function WeekdayCircles({
  days,
  tape = PLAIN_TAPE,
  size,
  onToggle,
}: {
  days: number[];
  tape?: Tape;
  size: number;
  onToggle?: (weekday: number) => void;
}) {
  const { i18n } = useTranslation();
  return (
    <View style={size > 30 ? styles.circlesWide : styles.circles}>
      {WEEKDAYS.map((weekday) => {
        const on = days.includes(weekday);
        const date = sampleDay(weekday);
        return (
          <Pressable
            key={weekday}
            accessibilityRole={onToggle ? 'checkbox' : 'text'}
            accessibilityState={{ checked: on }}
            accessibilityLabel={weekdayName(date, i18n.language)}
            disabled={!onToggle}
            onPress={() => onToggle?.(weekday)}
            style={[
              styles.circle,
              { width: size, height: size, backgroundColor: on ? tape.color : colors.backgroundAlt },
            ]}
          >
            <Text
              allowFontScaling={false}
              style={[
                styles.initial,
                { fontSize: size > 30 ? 17 : 13, color: on ? tape.on : colors.textSecondary },
              ]}
            >
              {weekdayInitial(date, i18n.language)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  time: {
    fontFamily: fonts.display,
    fontSize: 46,
    lineHeight: 52,
    letterSpacing: -1.4,
    color: colors.ink,
  },
  half: { fontSize: 20, letterSpacing: 0 },
  group: { gap: spacing.sm },
  heading: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  value: { flexShrink: 1, color: colors.accent },
  choices: { flexDirection: 'row', gap: spacing.sm },
  pill: {
    minHeight: 46,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choice: { flex: 1, paddingHorizontal: 4 },
  segments: {
    flexDirection: 'row',
    marginHorizontal: spacing.page,
    padding: 4,
    borderRadius: 24,
    backgroundColor: colors.backgroundAlt,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    paddingVertical: spacing.xs,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: {
    fontFamily: fonts.sansBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.ink,
    textAlign: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  // No `flex: 1` here: on a phone it shrinks a chip to its padding, without its word.
  chip: { flexShrink: 1, paddingHorizontal: 15 },
  pillSelected: { borderColor: colors.ink, backgroundColor: colors.ink },
  choiceText: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.ink,
    textAlign: 'center',
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  step: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.backgroundAlt,
  },
  circles: { flexDirection: 'row', gap: 4 },
  circlesWide: { flexDirection: 'row', justifyContent: 'space-between' },
  circle: { borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.sansBold, includeFontPadding: false },
});
