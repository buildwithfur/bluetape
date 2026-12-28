import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAllWork, useMembers, useSync } from '../../../src/api';
import { WeekdayCircles } from '../../../src/components/Choices';
import { ClockTime, PersonSection } from '../../../src/components/day';
import { DetailBar } from '../../../src/components/DetailBar';
import { othersFirst, toPeople, type Tape } from '../../../src/components/people';
import { PeopleFilter } from '../../../src/components/PeopleFilter';
import { RoundButton, StateView, ui } from '../../../src/components/ui';
import { dayAndDate, todayInSingapore } from '../../../src/dates';
import { byNextDay, groupByPerson, scheduleDays, type WorkItem } from '../../../src/day';
import { EVERYONE, NOBODY } from '../../../src/dayView';
import { useScheduleText } from '../../../src/schedule';
import { useReadWork } from '../../../src/reading';
import { noteSummary } from '../../../src/text';
import { RowWords } from '../../../src/components/LinkedWords';
import { colors, fonts, hairline, spacing, type } from '../../../src/theme';

function WorkRow({ item, tape, today }: { item: WorkItem; tape?: Tape; today: string }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const scheduleText = useScheduleText();
  const weekdays = item.schedule ? scheduleDays(item.schedule) : null;
  const note = noteSummary(item.note ?? '');

  const when = item.paused
    ? t('task.paused')
    : item.schedule
      ? weekdays
        ? null
        : scheduleText(item.schedule)
      : item.dueDate === null
        ? null
        : item.dueDate === today
          ? t('nav.today')
          : dayAndDate(item.dueDate, i18n.language);

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        router.push({ pathname: '/tasks/[id]', params: { id: item.id, kind: item.kind } })
      }
      style={styles.row}
    >
      <View style={[ui.rowText, item.paused && styles.dim]}>
        <Text style={styles.title}>
          <RowWords source={item.storedTitle} color={colors.ink} />
        </Text>
        {note ? (
          <Text numberOfLines={1} style={type.meta}>
            {note}
          </Text>
        ) : null}
        {weekdays ? (
          <View style={styles.weekdays}>
            <WeekdayCircles days={weekdays} tape={tape} size={24} />
          </View>
        ) : null}
      </View>
      <View style={styles.right}>
        {item.time ? <ClockTime time={item.time} /> : null}
        {when ? <Text style={styles.when}>{when}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Every unfinished task and every repeat, by person, whatever its day. */
export default function AllTasksScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  const work = useAllWork(sync.data?.role);
  const params = useLocalSearchParams<{ who?: string }>();
  const [picked, setWho] = useState(params.who ?? EVERYONE);
  const [folded, setFolded] = useState<string[]>([]);
  const today = todayInSingapore();

  const people = othersFirst(toPeople(members.data ?? []));
  const all = groupByPerson(byNextDay(useReadWork(work.data ?? []), today), people);
  const nobody = all.some((group) => !group.person);
  // The last of nobody's work can go while it is on show.
  const who = picked === NOBODY && work.data && !nobody ? EVERYONE : picked;
  const groups = all.filter(
    ({ person }) => who === EVERYONE || (person?.userId ?? NOBODY) === who,
  );

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar
        title={t('task.all')}
        right={
          <RoundButton
            icon="search"
            label={t('search.title')}
            onPress={() => router.push('/search')}
          />
        }
      />
      {people.length > 1 || nobody ? (
        <PeopleFilter people={people} nobody={nobody} selected={who} onSelect={setWho} />
      ) : null}
      {!work.data || !members.data ? (
        <StateView
          kind={work.isError || members.isError || sync.isError ? 'error' : 'loading'}
          onRetry={() => void Promise.all([sync.refetch(), members.refetch(), work.refetch()])}
        />
      ) : groups.length === 0 ? (
        <StateView kind="empty" message={t('today.nothingPlanned')} />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {groups.map(({ person, items }) => {
            const id = person?.userId ?? '';
            const isFolded = folded.includes(id);
            return (
              <PersonSection
                key={id}
                person={person}
                aside={t('today.tasks', { count: items.length })}
                folded={isFolded}
                onFold={() =>
                  setFolded(isFolded ? folded.filter((other) => other !== id) : [...folded, id])
                }
              >
                {items.map((item) => (
                  <WorkRow key={item.key} item={item} tape={person?.tape} today={today} />
                ))}
              </PersonSection>
            );
          })}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingBottom: spacing.xxl },
  row: {
    marginHorizontal: spacing.page,
    paddingVertical: 12,
    flexDirection: 'row',
    gap: 12,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  dim: { opacity: 0.4 },
  title: { fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 22, color: colors.ink },
  weekdays: { paddingTop: 5 },
  right: { alignItems: 'flex-end' },
  when: { fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 21, color: colors.textSecondary },
});
