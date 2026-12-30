import type { SyncResponse } from '@bluetape/core/contracts';
import type { Alarm } from '@bluetape/core/contracts/alarms';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { alarmSteps, type AlarmStep } from '../../../src/alarm';
import { useAlarm, useMembers, useSync } from '../../../src/api';
import {
  NOBODY_TAPE,
  RollAvatar,
  toPeople,
  type Person,
} from '../../../src/components/people';
import { ClockTime } from '../../../src/components/day';
import { DetailBar } from '../../../src/components/DetailBar';
import { Text } from '../../../src/components/Text';
import { RoundButton, StateView, ui } from '../../../src/components/ui';
import { dayAndDate, formatTimeInSingapore } from '../../../src/dates';
import { clockParts } from '../../../src/day';
import { colors, fonts, hairline, spacing, type } from '../../../src/theme';

function Step({ step, detail, last }: { step: AlarmStep; detail: string | null; last: boolean }) {
  const { t } = useTranslation();
  const color = step.kind === 'done' ? colors.accent : colors.ink;
  return (
    <View style={styles.step}>
      <View style={styles.at}>
        <ClockTime time={formatTimeInSingapore(step.at)} />
      </View>
      <View style={styles.line}>
        <View
          style={[
            styles.dot,
            { borderColor: color },
            step.kind === 'done' && { backgroundColor: color },
          ]}
        />
        {last ? null : <View style={styles.thread} />}
      </View>
      <View style={[ui.rowText, !last && styles.gap]}>
        <Text style={styles.what}>{t(`alarm.step.${step.kind}`)}</Text>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      </View>
    </View>
  );
}

function HowItWent({ alarm, people }: { alarm: Alarm; people: Person[] }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const person = people.find(({ userId }) => userId === alarm.userId);
  const tape = person?.tape ?? NOBODY_TAPE;
  const nameOf = (one: Person) => (one.you ? t('family.you') : one.name);
  const told = people.filter(({ userId }) => alarm.tells.includes(userId));
  const setBy = people.find(({ userId }) => userId === alarm.setBy);
  const steps = alarmSteps(alarm);

  const { clock, half } = clockParts(formatTimeInSingapore(alarm.ringAt), i18n.language);
  const when = [
    person ? nameOf(person) : null,
    dayAndDate(alarm.date, i18n.language),
    `${clock}${half}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const detailOf = (step: AlarmStep) => {
    if (step.kind === 'added') return setBy ? nameOf(setBy) : null;
    return step.end ? t(`alarm.end.${step.end}`) : null;
  };

  return (
    <>
      <View style={[styles.top, { backgroundColor: tape.color }]}>
        <SafeAreaView edges={['top']} style={styles.head}>
          <RoundButton plain icon="back" label={t('action.back')} onPress={() => router.back()} />
          <Text accessibilityRole="header" style={[styles.title, { color: tape.on }]}>
            {alarm.title}
          </Text>
          <Text style={[styles.when, { color: tape.on }]}>{when}</Text>
        </SafeAreaView>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View>
          {steps.map((step, index) => (
            <Step
              key={`${step.kind}-${step.at}`}
              step={step}
              detail={detailOf(step)}
              last={index === steps.length - 1}
            />
          ))}
        </View>
        {told.length > 0 ? (
          <View style={styles.told}>
            <View style={ui.rowText}>
              <Text style={styles.what}>
                {t(alarm.state === 'done' ? 'alarm.notified' : 'alarm.notifies')}
              </Text>
              <Text style={styles.detail}>{told.map(nameOf).join(', ')}</Text>
            </View>
            {told.map((one) => (
              <RollAvatar key={one.userId} label={one.name} tape={one.tape} size={38} />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </>
  );
}

function Loaded({ id, data }: { id: string; data: SyncResponse }) {
  const alarm = useAlarm(id);
  const members = useMembers(data.family.id);
  if (alarm.data && members.data) {
    return <HowItWent alarm={alarm.data} people={toPeople(members.data)} />;
  }
  return (
    <SafeAreaView edges={['top']}>
      <DetailBar />
      <StateView
        kind={alarm.isError || members.isError ? 'error' : 'loading'}
        onRetry={() => void Promise.all([alarm.refetch(), members.refetch()])}
      />
    </SafeAreaView>
  );
}

/** How one alarm went, for the family. */
export default function AlarmScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sync = useSync();
  return (
    <View style={ui.screen}>
      {sync.data ? (
        <Loaded id={id} data={sync.data} />
      ) : (
        <SafeAreaView edges={['top']}>
          <DetailBar />
          <StateView
            kind={sync.isPending ? 'loading' : 'error'}
            onRetry={() => void sync.refetch()}
          />
        </SafeAreaView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: spacing.page, paddingTop: 12, paddingBottom: 26 },
  head: { gap: 6 },
  title: { ...type.largeTitle, marginTop: 14 },
  when: { fontFamily: fonts.sansMedium, fontSize: 17, lineHeight: 23 },
  content: { gap: 24, paddingHorizontal: spacing.page, paddingVertical: 26 },
  step: { flexDirection: 'row', gap: 12 },
  at: { minWidth: 82 },
  line: { width: 18, alignItems: 'center' },
  dot: { marginTop: 4, width: 16, height: 16, borderRadius: 8, borderWidth: 4 },
  thread: { flex: 1, width: 2, backgroundColor: colors.border },
  gap: { paddingBottom: 20 },
  what: { fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 23, color: colors.ink },
  detail: { ...type.meta, fontSize: 15, lineHeight: 20 },
  told: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: 18,
    borderTopWidth: hairline,
    borderTopColor: colors.border,
  },
});
