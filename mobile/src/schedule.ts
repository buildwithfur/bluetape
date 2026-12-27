import { useTranslation } from 'react-i18next';
import type { Schedule } from '@bluetape/core/schedule';
import { sampleDay, shortWeekday, WEEKDAYS } from './dates';
import { scheduleDays } from './day';

/** Puts a repeat into words: `Tue and Fri`, `Mon to Sat`, `Monthly, day 1`. */
export function useScheduleText(): (schedule: Schedule) => string {
  const { t, i18n } = useTranslation();
  const name = (weekday: number) => shortWeekday(sampleDay(weekday), i18n.language);

  return (schedule) => {
    const chosen = scheduleDays(schedule);
    if (!chosen) return t('repeat.monthlyOn', { day: schedule.dayOfMonth });

    const days = WEEKDAYS.filter((weekday) => chosen.includes(weekday));
    if (days.length === 7) return t('repeat.everyDay');
    const first = WEEKDAYS.indexOf(days[0]!);
    const last = WEEKDAYS.indexOf(days[days.length - 1]!);
    const unbroken = last - first === days.length - 1;
    if (unbroken && first === 0 && last === 4) return t('repeat.weekdays');
    if (unbroken && days.length > 2) {
      return t('repeat.range', { from: name(days[0]!), to: name(days[days.length - 1]!) });
    }
    if (days.length === 1) return name(days[0]!);
    return t('repeat.list', {
      days: days.slice(0, -1).map(name).join(', '),
      last: name(days[days.length - 1]!),
    });
  };
}
