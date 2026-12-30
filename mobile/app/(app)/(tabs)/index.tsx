import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../../src/components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SyncResponse } from '@bluetape/core/contracts';
import { isBlocked, useAlarms } from '../../../src/alarms';
import { useAiPermission } from '../../../src/aiPermission';
import { useMembers, useSync, useToggleWork } from '../../../src/api';
import { LineIcon } from '../../../src/components/LineIcon';
import { MonthCalendar, WeekStrip } from '../../../src/components/Calendar';
import { DayRow, PersonSection, TapeStrip } from '../../../src/components/day';
import { useBarRoom } from '../../../src/bar';
import { useBringIntoView, type Lit } from '../../../src/components/Lit';
import {
  othersFirst,
  PLAIN_TAPE,
  RollAvatar,
  toPeople,
  type Person,
} from '../../../src/components/people';
import { EmptyDay } from '../../../src/components/EmptyDay';
import { PeopleFilter } from '../../../src/components/PeopleFilter';
import { RuleTape, Tape } from '../../../src/components/Tape';
import { SectionLabel, StateView, ui } from '../../../src/components/ui';
import { longDate, todayInSingapore, weekdayName } from '../../../src/dates';
import { dayItems, groupByPerson, type WorkItem } from '../../../src/day';
import { EVERYONE, NOBODY, useDayView } from '../../../src/dayView';
import { noteLines, plainText } from '../../../src/text';
import { useOnPhone } from '../../../src/onPhone/OnPhone';
import { canTalkTo } from '../../../src/talk';
import { useReadDay, useReadPages } from '../../../src/reading';
import { colors, fonts, radius, spacing, type } from '../../../src/theme';

interface ListProps {
  items: WorkItem[];
  people: Person[];
  day: string;
  litFor: (item: WorkItem) => Lit | undefined;
  onToggle: (item: WorkItem) => void;
  onOpen: (item: WorkItem) => void;
  /** Gives the way to talk live to someone, if there is one. */
  talkTo: (person: Person | null) => (() => void) | undefined;
}

/** The day under each person's tape. */
function FamilyDay({ items, people, day, litFor, onToggle, onOpen, talkTo }: ListProps) {
  const { t } = useTranslation();
  const { lit } = useDayView();
  const [folded, setFolded] = useState<string[]>([]);
  const today = day === todayInSingapore();
  const groups = groupByPerson(items, people);

  // A folded group opens for work that was just saved into it.
  const litIds = groups
    .filter((group) => group.items.some((item) => lit.includes(item.key)))
    .map(({ person }) => person?.userId ?? '')
    .join();
  useEffect(() => {
    if (lit.length > 0) setFolded((ids) => ids.filter((id) => !litIds.split(',').includes(id)));
  }, [lit, litIds]);

  const aside = (work: WorkItem[]) => {
    const count = work.filter((item) => !item.done).length;
    if (count === 0) return t('today.done');
    return today ? t('today.left', { count }) : t('today.tasks', { count });
  };

  return (
    <View style={styles.groups}>
      {groups.map(({ person, items: work }) => {
        const id = person?.userId ?? '';
        const isFolded = folded.includes(id);
        return (
          <PersonSection
            key={id}
            person={person}
            aside={aside(work)}
            folded={isFolded}
            onTalk={talkTo(person)}
            onFold={() =>
              setFolded(isFolded ? folded.filter((other) => other !== id) : [...folded, id])
            }
          >
            {work.map((item) => (
              <DayRow
                key={item.key}
                item={item}
                day={day}
                lit={litFor(item)}
                onToggle={onToggle}
                onOpen={onOpen}
              />
            ))}
          </PersonSection>
        );
      })}
    </View>
  );
}

/** One member's own day: set times stand out as strips of their tape. */
function OwnDay({ items, people, day, litFor, onToggle, onOpen }: ListProps) {
  const { t } = useTranslation();
  const anyTime = items.filter((item) => !item.time);
  const setTime = items.filter((item) => item.time);
  const left = anyTime.filter((item) => !item.done).length;
  const nextUp = setTime.find((item) => !item.done);
  const me = people.find((person) => person.you);

  return (
    <>
      {anyTime.length > 0 ? (
        <SectionLabel
          title={t('today.anyTime')}
          aside={left > 0 ? t('today.left', { count: left }) : undefined}
        />
      ) : null}
      {anyTime.map((item) => (
        <DayRow
          key={item.key}
          item={item}
          day={day}
          lit={litFor(item)}
          onToggle={onToggle}
          onOpen={onOpen}
        />
      ))}
      {setTime.length > 0 ? <SectionLabel title={t('today.setTime')} /> : null}
      {setTime.map((item) => (
        <TapeStrip
          key={item.key}
          item={item}
          day={day}
          person={item.assigneeId ? me : undefined}
          next={item === nextUp}
          lit={litFor(item)}
          onToggle={onToggle}
          onOpen={onOpen}
        />
      ))}
    </>
  );
}

function DayScreen({ base }: { base: SyncResponse }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const view = useDayView();
  const today = todayInSingapore();
  const day = view.day ?? today;
  const sync = useSync(day);
  const members = useMembers(base.family.id);
  const toggleWork = useToggleWork();
  const room = useBarRoom();
  const onPhone = useOnPhone();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const people = othersFirst(toPeople(members.data ?? []));
  const me = people.find((person) => person.you);

  // Owners and admins run the household; everyone else starts on their own day.
  const own = base.role === 'user';
  const { items: all, offer } = useReadDay(sync.data ? dayItems(sync.data) : []);
  const { withAi, withTalk } = useAiPermission();
  const { permissions } = useAlarms();
  const alarmsOff =
    permissions !== null &&
    isBlocked(permissions) &&
    all.some((item) => item.assigneeId === base.profile.userId && item.reminder && !item.done);
  const rules = useReadPages(sync.data?.pinnedRules ?? []);
  const nobodys = (item: WorkItem) =>
    !people.some((person) => person.userId === item.assigneeId);
  const nobody = members.data !== undefined && all.some(nobodys);
  // Someone who has left, or work that is no longer nobody's, can't stay picked.
  const canPick =
    view.who === EVERYONE ||
    (view.who === NOBODY ? nobody : people.some((person) => person.userId === view.who));
  const who = view.who && canPick ? view.who : own ? base.profile.userId : EVERYONE;
  const ownDay = own && who === base.profile.userId;
  const shows = (item: WorkItem) =>
    who === EVERYONE ||
    item.assigneeId === who ||
    (who === NOBODY && nobodys(item)) ||
    (ownDay && item.assigneeId === null);
  const items = all.filter(shows);

  // Saved work must be on show, so a filter that hides it gives way.
  const litItems = all.filter((item) => view.lit.includes(item.key));
  const litHidden = litItems.some((item) => !shows(item));
  const { showWho } = view;
  useEffect(() => {
    if (litHidden) showWho(EVERYONE);
  }, [litHidden, showWho]);

  const { list, content, bringIntoView } = useBringIntoView(room);
  const litFor = (item: WorkItem): Lit | undefined => {
    if (!view.lit.includes(item.key)) return undefined;
    const person = people.find((row) => row.userId === item.assigneeId);
    return {
      color: (person?.tape ?? PLAIN_TAPE).glow,
      // Only the first of several is brought into view.
      onShow: item.key === litItems[0]?.key ? bringIntoView : () => undefined,
      onEnd: view.dim,
    };
  };

  const pick = (date: string) => {
    setCalendarOpen(false);
    view.showDay(date === today ? null : date);
  };
  const refresh = async () => {
    setRefreshing(true);
    await sync.refetch();
    setRefreshing(false);
  };

  const talkTo = (person: Person | null) =>
    person && canTalkTo(base, person)
      ? () =>
          withTalk(() =>
            router.push({ pathname: '/talk/speak', params: { userId: person.userId } }),
          )
      : undefined;
  const talk = sync.data?.talk;
  const talker = people.find((person) => person.userId === talk?.speaker.userId);

  const Day = ownDay ? OwnDay : FamilyDay;
  const dayName = weekdayName(day, i18n.language);
  const date = longDate(day, i18n.language);
  const greeting = ownDay && day === today;
  const home = t(onPhone ? 'account.title' : 'family.title');

  return (
    <>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${dayName}, ${date}`}
          accessibilityState={{ expanded: calendarOpen }}
          onPress={() => setCalendarOpen(!calendarOpen)}
          style={styles.date}
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.4}
            style={styles.dayName}
          >
            {greeting ? t('today.greeting', { name: base.profile.displayName }) : dayName}
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.6}
            style={styles.dateText}
          >
            {greeting ? `${dayName}, ${date}` : date}
          </Text>
        </Pressable>
        {day === today ? null : (
          <Pressable
            accessibilityRole="button"
            onPress={() => pick(today)}
            style={[styles.pill, styles.todayPill]}
          >
            <Text
              maxFontSizeMultiplier={1.4}
              style={[styles.pillText, { color: colors.accent }]}
            >
              {t('nav.today')}
            </Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={home}
          onPress={() => router.push(onPhone ? '/account' : '/family')}
          style={own ? undefined : styles.pill}
        >
          {own ? (
            <RollAvatar
              label={base.profile.displayName}
              tape={me?.tape ?? PLAIN_TAPE}
              size={44}
            />
          ) : (
            <Text maxFontSizeMultiplier={1.4} style={styles.pillText}>
              {home}
            </Text>
          )}
        </Pressable>
      </View>

      {calendarOpen ? (
        <View style={styles.calendar}>
          <MonthCalendar selected={day} today={today} onPick={pick} />
        </View>
      ) : (
        <WeekStrip selected={day} today={today} onPick={pick} />
      )}

      {people.length > 1 ? (
        <PeopleFilter
          people={people}
          nobody={nobody}
          selected={who}
          onSelect={view.showWho}
        />
      ) : null}

      <ScrollView
        {...list}
        style={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.textTertiary}
          />
        }
      >
        <View ref={content} collapsable={false} style={{ paddingBottom: room }}>
          {!sync.data || members.isPending ? (
            <StateView
              kind={!sync.data && sync.isError ? 'error' : 'loading'}
              onRetry={() => void sync.refetch()}
            />
          ) : (
            <>
              {talk ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/talk/read', params: { id: talk.id } })}
                  style={styles.talk}
                >
                  <Tape color={(talker?.tape ?? PLAIN_TAPE).color}>
                    <LineIcon name="microphone" color={(talker?.tape ?? PLAIN_TAPE).on} />
                    <View style={ui.rowText}>
                      <Text style={[styles.talker, { color: (talker?.tape ?? PLAIN_TAPE).on }]}>
                        {talk.speaker.name}
                      </Text>
                      <Text style={[styles.talkKind, { color: (talker?.tape ?? PLAIN_TAPE).on }]}>
                        {t('talk.title')}
                      </Text>
                    </View>
                  </Tape>
                </Pressable>
              ) : null}
              {offer ? (
                <Pressable
                  accessibilityRole="button"
                  // Once allowed, the day translates by itself.
                  onPress={() => withAi(() => undefined)}
                  style={styles.offer}
                >
                  <LineIcon name="globe" />
                  <Text style={styles.offerText}>{t('reading.offer')}</Text>
                  <LineIcon name="next" />
                </Pressable>
              ) : null}
              {alarmsOff ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('/alarms')}
                  style={styles.offer}
                >
                  <LineIcon name="alarm" />
                  <Text style={styles.offerText}>{t('alarm.allow')}</Text>
                  <LineIcon name="next" />
                </Pressable>
              ) : null}
              {rules.map((rule) => (
                <Pressable
                  key={rule.id}
                  accessibilityRole="button"
                  onPress={() => router.push(`/rules/${rule.id}`)}
                  style={styles.rule}
                >
                  <RuleTape
                    title={plainText(rule.title)}
                    detail={noteLines(rule.content)
                      .map(({ text }) => text)
                      .join(' ')}
                    pin="before"
                  />
                </Pressable>
              ))}
              {items.length === 0 ? (
                <EmptyDay
                  day={day}
                  role={base.role}
                  shows={shows}
                  everyone={who === EVERYONE}
                  userId={base.profile.userId}
                />
              ) : (
                <Day
                  items={items}
                  people={people}
                  day={day}
                  litFor={litFor}
                  talkTo={talkTo}
                  onToggle={({ kind, id }) => toggleWork.mutate({ kind, id, day })}
                  onOpen={({ kind, id }) =>
                    router.push({ pathname: '/tasks/[id]', params: { id, kind, day } })
                  }
                />
              )}
            </>
          )}
        </View>
      </ScrollView>
    </>
  );
}

export default function TodayScreen() {
  const sync = useSync();

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      {sync.data ? (
        <DayScreen base={sync.data} />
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
    minHeight: 80,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.page,
    paddingTop: 14,
    paddingBottom: spacing.sm,
  },
  date: { flex: 1, minWidth: 0 },
  dayName: { ...type.largeTitle, fontSize: 32, lineHeight: 36, letterSpacing: -0.64 },
  dateText: { ...type.meta, fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 20 },
  pill: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: radius.full,
    backgroundColor: colors.backgroundAlt,
    justifyContent: 'center',
  },
  todayPill: {
    paddingHorizontal: spacing.md,
    borderWidth: 2,
    borderColor: colors.accent,
    backgroundColor: colors.background,
  },
  pillText: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.ink },
  calendar: { paddingHorizontal: spacing.page, paddingBottom: 14 },
  list: { flex: 1 },
  groups: { gap: 12 },
  offer: {
    minHeight: 52,
    marginHorizontal: spacing.page,
    marginBottom: 12,
    paddingLeft: 14,
    paddingRight: 12,
    paddingVertical: 6,
    borderRadius: radius.md,
    backgroundColor: colors.backgroundAlt,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  offerText: { ...type.button, flex: 1, color: colors.ink },
  rule: { marginBottom: 12 },
  talk: { marginBottom: 12 },
  talker: { fontFamily: fonts.display, fontSize: 21, lineHeight: 27 },
  talkKind: { fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 20 },
});
