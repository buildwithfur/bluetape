import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Routine } from '@bluetape/core/contracts';
import { useMembers, useRoutines, useRules, useSync } from '../../src/api';
import { DetailBar } from '../../src/components/DetailBar';
import { LineIcon } from '../../src/components/LineIcon';
import { RollAvatar, toPeople } from '../../src/components/people';
import { SectionLabel, StateView, ui } from '../../src/components/ui';
import { weekdayName } from '../../src/dates';
import { clockParts } from '../../src/day';
import { plainText } from '../../src/text';
import { colors, spacing, type } from '../../src/theme';

/** 1 January 2023 was a Sunday, which is day 0. */
const dayName = (day: number, locale: string) => weekdayName(`2023-01-0${day + 1}`, locale);

function useSchedule() {
  const { t, i18n } = useTranslation();
  return (routine: Routine): string => {
    const time = routine.timeOfDay ? clockParts(routine.timeOfDay) : null;
    return [
      routine.frequency === 'weekly' && routine.dayOfWeek !== null
        ? dayName(routine.dayOfWeek, i18n.language)
        : t(`routine.section.${routine.frequency}`),
      routine.frequency === 'monthly' ? routine.dayOfMonth : null,
      time ? `${time.clock} ${time.half}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  };
}

export default function RoutinesAndRulesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  const routines = useRoutines();
  const rules = useRules();
  const schedule = useSchedule();
  const people = toPeople(members.data ?? []);

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar title={t('family.routinesAndRules')} />
      {!routines.data || !rules.data ? (
        <StateView
          kind={routines.isError || rules.isError ? 'error' : 'loading'}
          onRetry={() => void Promise.all([routines.refetch(), rules.refetch()])}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <SectionLabel title={t('routine.all')} />
          {routines.data.length === 0 ? <StateView kind="empty" /> : null}
          {routines.data.map((routine) => {
            const person = people.find((row) => row.userId === routine.assigneeId);
            return (
              <View key={routine.id} style={ui.row}>
                <View style={ui.rowText}>
                  <Text style={ui.rowTitle}>{plainText(routine.title)}</Text>
                  <Text style={type.meta}>{schedule(routine)}</Text>
                  {routine.description ? (
                    <Text style={[type.meta, styles.description]}>
                      {plainText(routine.description)}
                    </Text>
                  ) : null}
                </View>
                {person ? (
                  <View accessible accessibilityLabel={person.name}>
                    <RollAvatar label={person.name} tape={person.tape} size={32} />
                  </View>
                ) : null}
              </View>
            );
          })}

          <SectionLabel title={t('rule.all')} />
          {rules.data.length === 0 ? <StateView kind="empty" /> : null}
          {rules.data.map((rule) => (
            <Pressable
              key={rule.id}
              accessibilityRole="button"
              onPress={() => router.push(`/rules/${rule.id}`)}
              style={ui.row}
            >
              <Text style={[ui.rowTitle, ui.rowText]}>{plainText(rule.title)}</Text>
              <LineIcon name="next" size={20} color={colors.textSecondary} />
            </Pressable>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxl },
  description: { marginTop: 4 },
});
