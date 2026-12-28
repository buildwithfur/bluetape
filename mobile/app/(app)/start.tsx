import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SyncResponse } from '@bluetape/core/contracts';
import { useAddWork, useFamily, useMembers, useSync } from '../../src/api';
import { Drawing } from '../../src/components/Empty';
import { FormError, LinkButton, PillButton } from '../../src/components/form';
import { LineIcon } from '../../src/components/LineIcon';
import { PLAIN_TAPE, RollAvatar, toPeople } from '../../src/components/people';
import { ActionRow } from '../../src/components/rows';
import { StepBar } from '../../src/components/setUp';
import { StateView, ui } from '../../src/components/ui';
import { todayInSingapore } from '../../src/dates';
import { clockParts, nextDay } from '../../src/day';
import { useDayView } from '../../src/dayView';
import { JOB_DRAWINGS } from '../../src/drawings';
import { JOB_IDS, JOBS, jobWork, type JobId } from '../../src/jobs';
import { useScheduleText } from '../../src/schedule';
import { tallText } from '../../src/text';
import { colors, fonts, hairline, radius, spacing, type } from '../../src/theme';
import { useShareInvite } from '../../src/useShareInvite';

function Title({ text }: { text: string }) {
  return (
    <Text accessibilityRole="header" style={[type.largeTitle, tallText(text, 36)]}>
      {text}
    </Text>
  );
}

function People({ base, onNext }: { base: SyncResponse; onNext: () => void }) {
  const { t } = useTranslation();
  const family = useFamily(base.family.id);
  const members = useMembers(base.family.id);
  const share = useShareInvite();
  const [shared, setShared] = useState(false);
  const me = toPeople(members.data ?? []).find((person) => person.you);
  const token = family.data?.inviteToken;
  const name = base.profile.displayName;

  return (
    <>
      <StepBar step={2}>
        {shared ? null : <LinkButton label={t('action.skip')} onPress={onNext} />}
      </StepBar>
      <ScrollView style={styles.fill} contentContainerStyle={styles.page}>
        <Title text={t('start.who')} />
        <View>
          <View style={styles.person}>
            <RollAvatar label={name} tape={me?.tape ?? PLAIN_TAPE} size={50} />
            <View style={ui.rowText}>
              <Text style={[styles.name, tallText(name, 18)]}>{name}</Text>
              <Text style={[type.meta, tallText(t('family.you'), 14)]}>{t('family.you')}</Text>
            </View>
          </View>
          {token ? (
            <ActionRow
              label={t('invite.shareFamily')}
              onPress={() =>
                void share(base.family.name, token).then((sent) => {
                  if (sent) setShared(true);
                })
              }
            />
          ) : null}
        </View>
      </ScrollView>
      {shared ? (
        <View style={styles.footer}>
          <PillButton tone="accent" label={t('action.next')} onPress={onNext} />
        </View>
      ) : null}
    </>
  );
}

function JobCard({
  id,
  picked,
  disabled,
  onPress,
}: {
  id: JobId;
  picked: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  const scheduleText = useScheduleText();
  const { schedule, time } = JOBS[id];
  const at = time ? clockParts(time, i18n.language) : null;
  const title = t(`job.${id}`);
  const when = [scheduleText(schedule), at && `${at.clock}${at.half}`].filter(Boolean).join(', ');
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: picked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.card, picked && { borderColor: colors.accent }]}
    >
      <Drawing drawing={JOB_DRAWINGS[id]} size={52} />
      <View>
        <Text style={[styles.job, tallText(title, 16)]}>{title}</Text>
        <Text style={[type.meta, tallText(when, 14)]}>{when}</Text>
      </View>
      {picked ? (
        <View style={styles.badge}>
          <LineIcon name="check" size={18} color={colors.textOnAccent} weight={3} />
        </View>
      ) : null}
    </Pressable>
  );
}

function Jobs({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const view = useDayView();
  const add = useAddWork();
  const [picked, setPicked] = useState<JobId[]>([]);
  // Kept across tries, so that all of them are lit in the end.
  const [dueToday, setDueToday] = useState<string[]>([]);

  const finish = () => {
    const today = todayInSingapore();
    const due = [...dueToday];
    add.mutate(
      {
        inputs: picked.map((id) => jobWork(id, t(`job.${id}`), userId)),
        onSaved: (saved, index) => {
          if (nextDay(saved, today) === today) due.push(saved.key);
          setDueToday([...due]);
          setPicked((ids) => ids.filter((id) => id !== picked[index]));
        },
      },
      {
        onSuccess: () => {
          view.land(due, null);
          router.replace('/');
        },
      },
    );
  };

  // The count stays put while they are being saved.
  const count = add.isPending ? add.variables.inputs.length : picked.length;

  return (
    <>
      <StepBar step={3}>
        {count === 0 ? (
          <LinkButton label={t('action.skip')} onPress={() => router.replace('/')} />
        ) : null}
      </StepBar>
      <ScrollView style={styles.fill} contentContainerStyle={styles.page}>
        <Title text={t('start.jobs')} />
        <View style={styles.cards}>
          {JOB_IDS.map((id) => (
            <JobCard
              key={id}
              id={id}
              picked={picked.includes(id)}
              disabled={add.isPending}
              onPress={() =>
                setPicked((ids) =>
                  ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
                )
              }
            />
          ))}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <FormError message={add.isError ? t('common.saveFailed') : null} />
        <PillButton
          tone="accent"
          label={count === 0 ? t('action.add') : t('start.addJobs', { count })}
          disabled={count === 0}
          busy={add.isPending}
          onPress={finish}
        />
      </View>
    </>
  );
}

/** After a family is made: who else is in it, then the work to begin with. Both can be skipped. */
export default function StartScreen() {
  const sync = useSync();
  const [step, setStep] = useState<'people' | 'jobs'>('people');

  return (
    <SafeAreaView style={ui.screen}>
      {!sync.data ? (
        <StateView
          kind={sync.isPending ? 'loading' : 'error'}
          onRetry={() => void sync.refetch()}
        />
      ) : step === 'people' ? (
        <People base={sync.data} onNext={() => setStep('jobs')} />
      ) : (
        <Jobs userId={sync.data.profile.userId} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { gap: 18, paddingHorizontal: spacing.page, paddingTop: spacing.sm, paddingBottom: spacing.md },
  person: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  name: { fontFamily: fonts.sansBold, fontSize: 18, lineHeight: 24, color: colors.ink },
  cards: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  card: {
    width: '48.5%',
    minHeight: 134,
    padding: 12,
    gap: 12,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: radius.md,
    justifyContent: 'space-between',
  },
  job: { fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 21, color: colors.ink },
  badge: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  footer: { gap: 10, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
