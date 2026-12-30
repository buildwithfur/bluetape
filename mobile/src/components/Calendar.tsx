import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import {
  dayAndDate,
  dayOfMonth,
  monthCells,
  monthName,
  monthStart,
  sampleDay,
  shortWeekday,
  weekdayInitial,
  WEEKDAYS,
  weekOf,
} from '../dates';
import { colors, fonts } from '../theme';
import { LineIcon } from './LineIcon';

interface DaysProps {
  selected: string | null;
  today: string;
  onPick: (date: string) => void;
}

/** The week around the chosen day. */
export function WeekStrip({ selected, today, onPick }: DaysProps) {
  const { i18n } = useTranslation();
  return (
    <View style={styles.week}>
      {weekOf(selected ?? today).map((date) => {
        const on = date === selected;
        const color = on ? colors.textOnAccent : date === today ? colors.accent : colors.ink;
        return (
          <Pressable
            key={date}
            accessibilityRole="button"
            accessibilityLabel={dayAndDate(date, i18n.language)}
            accessibilityState={{ selected: on }}
            onPress={() => onPick(date)}
            style={[styles.weekDay, on && styles.on]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              maxFontSizeMultiplier={1.2}
              style={[styles.weekName, { color }]}
            >
              {shortWeekday(date, i18n.language)}
            </Text>
            <Text maxFontSizeMultiplier={1.2} style={[styles.weekNumber, { color }]}>
              {dayOfMonth(date)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A month to pick a day from. Days before `from` cannot be picked. */
export function MonthCalendar({ selected, today, from, onPick }: DaysProps & { from?: string }) {
  const { t, i18n } = useTranslation();
  const [month, setMonth] = useState(() => monthStart(selected ?? today));

  return (
    <View>
      <View style={styles.monthBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('calendar.earlier')}
          onPress={() => setMonth(monthStart(month, -1))}
          style={styles.arrow}
        >
          <LineIcon name="back" />
        </Pressable>
        <Text accessibilityLiveRegion="polite" style={styles.month}>
          {monthName(month, i18n.language)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('calendar.later')}
          onPress={() => setMonth(monthStart(month, 1))}
          style={styles.arrow}
        >
          <LineIcon name="next" />
        </Pressable>
      </View>
      <View style={styles.grid}>
        {WEEKDAYS.map((weekday) => (
          <View key={weekday} style={styles.cell}>
            <Text maxFontSizeMultiplier={1.2} style={[styles.number, styles.initial]}>
              {weekdayInitial(sampleDay(weekday), i18n.language)}
            </Text>
          </View>
        ))}
        {monthCells(month).map((date, index) => {
          if (!date) return <View key={`gap-${index}`} style={styles.cell} />;
          const on = date === selected;
          const past = from !== undefined && date < from;
          const color = on
            ? colors.textOnAccent
            : past
              ? colors.textDisabled
              : date === today
                ? colors.accent
                : colors.ink;
          return (
            <Pressable
              key={date}
              accessibilityRole="button"
              accessibilityLabel={dayAndDate(date, i18n.language)}
              accessibilityState={{ selected: on, disabled: past }}
              disabled={past}
              onPress={() => onPick(date)}
              style={styles.cell}
            >
              <View style={[styles.day, on && styles.on]}>
                <Text maxFontSizeMultiplier={1.2} style={[styles.number, { color }]}>
                  {dayOfMonth(date)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  on: { backgroundColor: colors.ink },
  week: { flexDirection: 'row', marginHorizontal: 14, marginBottom: 10 },
  weekDay: {
    flex: 1,
    height: 60,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  weekName: { fontFamily: fonts.sansMedium, fontSize: 13, lineHeight: 18 },
  weekNumber: { fontFamily: fonts.display, fontSize: 20, lineHeight: 23 },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  month: {
    flexShrink: 1,
    fontFamily: fonts.display,
    fontSize: 19,
    lineHeight: 25,
    color: colors.ink,
    textAlign: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  // Just under a seventh: at some widths seven exact sevenths round up and push Sunday to the next row.
  cell: { width: '14.28%', height: 40, alignItems: 'center', justifyContent: 'center' },
  day: { width: 44, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  number: { fontFamily: fonts.sansSemiBold, fontSize: 16, lineHeight: 21 },
  initial: { color: colors.textSecondary },
});
