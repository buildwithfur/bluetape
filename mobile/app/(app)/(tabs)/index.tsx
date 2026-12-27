import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SyncResponse } from '@bluetape/core/contracts';
import { useMembers, useSync, useToggleRoutine, useToggleTask } from '../../../src/api';
import { DayRow, DaySection, TapeStrip } from '../../../src/components/day';
import { PLAIN_TAPE, RollAvatar, toPeople, type Person } from '../../../src/components/people';
import { StateView, ui } from '../../../src/components/ui';
import { todayInSingapore, weekdayName } from '../../../src/dates';
import { buildDay, type DayItem } from '../../../src/day';
import { colors, fonts, radius, spacing, type } from '../../../src/theme';

const EVERYONE = 'everyone';

function PeopleFilter({
  people,
  selected,
  onSelect,
}: {
  people: Person[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const options = [
    { id: EVERYONE, name: t('today.everyone'), label: String(people.length), tape: PLAIN_TAPE },
    ...people.map((person) => ({
      id: person.userId,
      name: person.name,
      label: person.name,
      tape: person.tape,
    })),
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.peopleRow}
      contentContainerStyle={styles.people}
    >
      {options.map((option) => (
        <Pressable
          key={option.id}
          accessibilityRole="button"
          accessibilityLabel={option.name}
          accessibilityState={{ selected: option.id === selected }}
          onPress={() => onSelect(option.id)}
          style={[styles.person, option.id === selected && styles.personSelected]}
        >
          <RollAvatar label={option.label} tape={option.tape} size={40} />
          <Text numberOfLines={1} style={styles.personName}>
            {option.name}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function DayScreen({
  data,
  refreshing,
  onRefresh,
}: {
  data: SyncResponse;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const members = useMembers(data.family.id);
  const toggleRoutine = useToggleRoutine(data.date);
  const toggleTask = useToggleTask();
  const [selected, setSelected] = useState(EVERYONE);

  const people = useMemo(() => toPeople(members.data ?? []), [members.data]);
  const personFor = (item: DayItem) => people.find((person) => person.userId === item.assigneeId);
  const me = people.find((person) => person.you);

  // Owners and admins run the household; everyone else sees their own day.
  const ownDay = data.role === 'user';
  const day = buildDay(data, (item) => {
    if (ownDay) return item.assigneeId === null || item.assigneeId === data.profile.userId;
    return selected === EVERYONE || item.assigneeId === selected;
  });
  const left = day.anyTime.filter((item) => !item.done).length;
  const empty = day.anyTime.length === 0 && day.setTime.length === 0;

  const toggle = (item: DayItem) => {
    if (item.kind === 'routine') toggleRoutine.mutate(item.id);
    else toggleTask.mutate(item.id);
  };
  const open = (item: DayItem) => router.push(`/tasks/${item.id}`);

  return (
    <>
      <View style={styles.header}>
        <Text accessibilityRole="header" numberOfLines={1} style={[type.largeTitle, styles.title]}>
          {ownDay
            ? t('today.greeting', { name: data.profile.displayName })
            : weekdayName(data.date, i18n.language)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('family.title')}
          onPress={() => router.push('/family')}
          hitSlop={4}
          style={ownDay ? undefined : styles.family}
        >
          {ownDay ? (
            <RollAvatar
              label={data.profile.displayName}
              tape={me?.tape ?? PLAIN_TAPE}
              size={44}
            />
          ) : (
            <Text style={styles.familyText}>{t('family.title')}</Text>
          )}
        </Pressable>
      </View>

      {!ownDay && people.length > 1 ? (
        <PeopleFilter people={people} selected={selected} onSelect={setSelected} />
      ) : null}

      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textTertiary} />
        }
      >
        {data.pinnedRules.map((rule) => (
          <Pressable
            key={rule.id}
            accessibilityRole="button"
            onPress={() => router.push(`/rules/${rule.id}`)}
            style={styles.rule}
          >
            <Text numberOfLines={2} style={styles.ruleText}>
              {rule.title}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
          </Pressable>
        ))}

        {empty ? <Text style={styles.empty}>{t('today.nothingPlanned')}</Text> : null}

        {day.anyTime.length > 0 ? (
          <>
            <DaySection
              title={t('today.anyTime')}
              aside={left > 0 ? t('today.left', { count: left }) : undefined}
            />
            {day.anyTime.map((item) => (
              <DayRow
                key={item.key}
                item={item}
                person={ownDay ? undefined : personFor(item)}
                onToggle={toggle}
                onOpen={item.kind === 'task' ? open : undefined}
              />
            ))}
          </>
        ) : null}

        {day.setTime.length > 0 ? (
          <>
            <DaySection title={t('today.setTime')} />
            {day.setTime.map((item) =>
              ownDay ? (
                <TapeStrip key={item.key} item={item} person={personFor(item)} onToggle={toggle} />
              ) : (
                <DayRow
                  key={item.key}
                  item={item}
                  person={personFor(item)}
                  onToggle={toggle}
                  onOpen={item.kind === 'task' ? open : undefined}
                />
              ),
            )}
          </>
        ) : null}
      </ScrollView>
    </>
  );
}

export default function TodayScreen() {
  const sync = useSync(todayInSingapore());
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await sync.refetch();
    setRefreshing(false);
  };

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      {sync.data ? (
        <DayScreen data={sync.data} refreshing={refreshing} onRefresh={() => void onRefresh()} />
      ) : (
        <StateView
          kind={sync.isPending ? 'loading' : 'error'}
          message={sync.error instanceof Error ? sync.error.message : undefined}
          onRetry={() => void sync.refetch()}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: spacing.page,
    paddingTop: spacing.md,
    paddingBottom: 14,
  },
  title: { flexShrink: 1 },
  family: {
    height: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    backgroundColor: colors.backgroundAlt,
    justifyContent: 'center',
  },
  familyText: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.ink },
  peopleRow: { flexGrow: 0 },
  people: { flexGrow: 1, justifyContent: 'space-between', paddingHorizontal: 16, gap: 4 },
  person: { width: 66, paddingVertical: 6, borderRadius: 16, alignItems: 'center', gap: 4 },
  personSelected: { backgroundColor: colors.border },
  personName: { fontFamily: fonts.sansSemiBold, fontSize: 14, lineHeight: 18, color: colors.ink },
  list: { flex: 1 },
  listContent: { paddingBottom: spacing.xl },
  rule: {
    minHeight: 48,
    marginTop: spacing.sm,
    marginHorizontal: spacing.page,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.backgroundAlt,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  ruleText: { ...type.rowTitle, flex: 1 },
  empty: {
    ...type.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xxl,
  },
});
