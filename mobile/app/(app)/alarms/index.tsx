import type { SyncResponse } from '@bluetape/core/contracts';
import type { QuietHours } from '@bluetape/core/contracts/profile';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAlarms } from '../../../src/alarms';
import { useMembers, useSetQuietHours, useSync } from '../../../src/api';
import { Group, TimeSteps, WeekdayCircles } from '../../../src/components/Choices';
import { DetailBar } from '../../../src/components/DetailBar';
import { FormError } from '../../../src/components/form';
import { Rows, SwitchRow, ValueRow } from '../../../src/components/rows';
import { StateView, ui } from '../../../src/components/ui';
import { useScheduleText } from '../../../src/schedule';
import { spacing } from '../../../src/theme';

const OFFICE_HOURS: QuietHours = { start: '09:00', end: '18:00', days: [1, 2, 3, 4, 5] };

/** What this phone allows. */
function OnThisPhone() {
  const { t } = useTranslation();
  const { permissions, ask } = useAlarms();
  if (!permissions) return <StateView kind="loading" />;

  const { notifications, supported, alarms, fullScreen } = permissions;
  const row = (what: Parameters<typeof ask>[0], label: string, on: boolean) => (
    <ValueRow
      label={label}
      value={t(on ? 'alarm.on' : 'alarm.off')}
      onPress={on ? undefined : () => void ask(what)}
    />
  );
  return (
    <Rows>
      {row('notifications', t('alarm.notifications'), notifications)}
      {supported ? (
        row('alarms', t('alarm.alarms'), alarms)
      ) : (
        <ValueRow label={t('alarm.alarms')} value={t('alarm.newerPhone')} />
      )}
      {fullScreen ? null : row('fullScreen', t('alarm.lockScreen'), false)}
    </Rows>
  );
}

function QuietHoursForm({ saved }: { saved: QuietHours | null }) {
  const { t } = useTranslation();
  const scheduleText = useScheduleText();
  const save = useSetQuietHours();
  const [quiet, setQuiet] = useState(saved);

  const change = (next: QuietHours | null) => {
    setQuiet(next);
    // The two meet for a moment when one is moved past the other.
    if (next?.start === next?.end && next) return;
    save.mutate(next);
  };
  const toggleDay = (day: number) => {
    if (!quiet) return;
    const without = quiet.days.filter((other) => other !== day);
    if (without.length === quiet.days.length) change({ ...quiet, days: [...quiet.days, day] });
    else if (without.length > 0) change({ ...quiet, days: without });
  };

  return (
    <>
      <Rows>
        <SwitchRow
          label={t('alarm.quietHours')}
          value={quiet !== null}
          onChange={(on) => change(on ? (saved ?? OFFICE_HOURS) : null)}
        />
      </Rows>
      {quiet ? (
        <>
          <Group label={t('alarm.quietFrom')}>
            <TimeSteps time={quiet.start} onChange={(start) => change({ ...quiet, start })} />
          </Group>
          <Group label={t('alarm.quietTo')}>
            <TimeSteps time={quiet.end} onChange={(end) => change({ ...quiet, end })} />
          </Group>
          <Group
            label={t('task.day')}
            value={scheduleText({ frequency: 'weekly', daysOfWeek: quiet.days, dayOfMonth: null })}
          >
            <WeekdayCircles days={quiet.days} size={44} onToggle={toggleDay} />
          </Group>
        </>
      ) : null}
      <FormError message={save.isError ? t('common.saveFailed') : null} />
    </>
  );
}

function AlarmSettings({ data }: { data: SyncResponse }) {
  const members = useMembers(data.family.id);
  const me = members.data?.find(({ you }) => you);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <OnThisPhone />
      {/* They count for nobody whose alarms always ring. */}
      {me && !me.alwaysRings ? <QuietHoursForm saved={data.profile.quietHours} /> : null}
    </ScrollView>
  );
}

/** The person's own alarms: what this phone allows, and when others can't make it ring. */
export default function AlarmsScreen() {
  const { t } = useTranslation();
  const sync = useSync();
  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar title={t('alarm.alarms')} />
      {sync.data ? (
        <AlarmSettings data={sync.data} />
      ) : (
        <StateView
          kind={sync.isPending ? 'loading' : 'error'}
          onRetry={() => void sync.refetch()}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 22, paddingHorizontal: spacing.page, paddingTop: 4, paddingBottom: spacing.xxl },
});
