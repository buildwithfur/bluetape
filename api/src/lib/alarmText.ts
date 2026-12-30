import { singaporeToday } from './date.js';

/** What alarms and their notifications say, in the language of whoever gets them. */

interface Words {
  done: string;
  stop: string;
  snooze: string;
  from: (name: string) => string;
  alarmAt: (time: string) => string;
  alarmOff: string;
  isDone: (name: string) => string;
  notDone: (name: string) => string;
}

const WORDS: Record<string, Words> = {
  en: {
    done: 'It’s done',
    stop: 'Stop',
    snooze: 'Snooze 2 min',
    from: (name) => `From ${name}`,
    alarmAt: (time) => `Alarm, ${time}`,
    alarmOff: 'Alarm off',
    isDone: (name) => `${name}: done`,
    notDone: (name) => `${name}: not done yet`,
  },
  id: {
    done: 'Sudah selesai',
    stop: 'Hentikan',
    snooze: 'Tunda 2 menit',
    from: (name) => `Dari ${name}`,
    alarmAt: (time) => `Alarm, ${time}`,
    alarmOff: 'Alarm dimatikan',
    isDone: (name) => `${name}: selesai`,
    notDone: (name) => `${name}: belum selesai`,
  },
  my: {
    done: 'ပြီးပါပြီ',
    stop: 'ရပ်ရန်',
    snooze: '၂ မိနစ်နေမှ',
    from: (name) => `${name} ထံမှ`,
    alarmAt: (time) => `နှိုးစက်၊ ${time}`,
    alarmOff: 'နှိုးစက် ပိတ်ပြီး',
    isDone: (name) => `${name} - ပြီးပါပြီ`,
    notDone: (name) => `${name} - မပြီးသေးပါ`,
  },
};

export const alarmWords = (locale: string | null | undefined): Words =>
  WORDS[locale ?? 'en'] ?? WORDS.en!;

/** "6:00 pm", with the weekday when it is not today. */
export function alarmTime(at: number, locale: string | null | undefined, now: number): string {
  const known = locale && locale in WORDS ? locale : 'en';
  const today = singaporeToday(at) === singaporeToday(now);
  return new Intl.DateTimeFormat(known === 'en' ? 'en-SG' : known, {
    timeZone: 'Asia/Singapore',
    hour: 'numeric',
    minute: '2-digit',
    ...(today ? {} : { weekday: 'short' }),
  }).format(at);
}
