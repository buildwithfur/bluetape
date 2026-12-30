import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Linking, Platform } from 'react-native';
import { remindersOf } from './alarm';
import { useSync } from './api';
import { dayItems } from './day';
import { askAlarms, askFullScreen } from './familyAlarm';
import { useOnPhone } from './onPhone/OnPhone';
import {
  isNewToken,
  NOTICE_CHANNEL,
  readPermissions,
  registerPhone,
  stay,
  type PhonePermissions,
} from './phone';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

type Ask = 'notifications' | 'alarms' | 'fullScreen';

interface Alarms {
  /** What this phone allows. Null until that is known. */
  permissions: PhonePermissions | null;
  /** Asks for one of them, in the app or in Settings. */
  ask: (what: Ask) => Promise<void>;
}

const AlarmsContext = createContext<Alarms | null>(null);

export function useAlarms(): Alarms {
  const alarms = useContext(AlarmsContext);
  if (!alarms) throw new Error('useAlarms needs an AlarmsProvider');
  return alarms;
}

/** Whether something that would ring or show here can't. */
export const isBlocked = ({ supported, alarms, notifications }: PhonePermissions) =>
  !notifications || (supported && !alarms);

async function askFor(what: Ask): Promise<void> {
  if (what === 'alarms') return askAlarms();
  if (what === 'fullScreen') return askFullScreen();
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  if (granted) return;
  if (canAskAgain) await Notifications.requestPermissionsAsync();
  else await Linking.openSettings();
}

/** Without an account there is no family to set alarms, and no server to keep them. */
const NONE: Alarms = { permissions: null, ask: async () => undefined };

/** Keeps this phone's alarms the same as the server's, and opens notifications. */
function FamilyAlarms({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const sync = useSync();
  const [permissions, setPermissions] = useState<PhonePermissions | null>(null);

  const refresh = useCallback(async () => {
    const now = await readPermissions();
    setPermissions(now);
    // Without a connection the phone keeps what it has. Opening the app tries again.
    await registerPhone(now);
  }, []);

  // Declared before the first refresh: someone has signed in.
  useEffect(stay, []);

  const reminders = sync.data
    ? remindersOf(dayItems(sync.data), sync.data.profile.userId)
    : undefined;
  useEffect(() => {
    void refresh().catch(() => undefined);
  }, [refresh, reminders, i18n.language]);

  useEffect(() => {
    const again = () => void refresh().catch(() => undefined);
    const state = AppState.addEventListener('change', (next) => {
      if (next === 'active') again();
    });
    const token = Notifications.addPushTokenListener(({ data }) => {
      if (isNewToken(data)) again();
    });
    return () => {
      state.remove();
      token.remove();
    };
  }, [refresh]);

  const channel = t('alarm.reminder');
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    void Notifications.setNotificationChannelAsync(NOTICE_CHANNEL, {
      name: channel,
      importance: Notifications.AndroidImportance.HIGH,
    }).catch(() => undefined);
  }, [channel]);

  const opened = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const link = opened?.notification.request.content.data?.link;
    if (typeof link !== 'string' || !link.startsWith('/')) return;
    Notifications.clearLastNotificationResponse();
    router.push(link);
  }, [opened, router]);

  const value = useMemo<Alarms>(
    () => ({
      permissions,
      ask: async (what) => {
        await askFor(what).catch(() => undefined);
        await refresh().catch(() => undefined);
      },
    }),
    [permissions, refresh],
  );
  return <AlarmsContext value={value}>{children}</AlarmsContext>;
}

export function AlarmsProvider({ children }: { children: ReactNode }) {
  if (useOnPhone()) return <AlarmsContext value={NONE}>{children}</AlarmsContext>;
  return <FamilyAlarms>{children}</FamilyAlarms>;
}
