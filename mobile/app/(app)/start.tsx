import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { FamilyMember, SyncResponse } from '@bluetape/core/contracts';
import { useAddWork, useFamily, useMembers, useSync } from '../../src/api';
import { Drawing } from '../../src/components/Empty';
import { FormError, LinkButton, PillButton, SmallButton } from '../../src/components/form';
import { FormScroll } from '../../src/components/FormScroll';
import { InviteWays, usePersonLink } from '../../src/components/InviteWays';
import { KeyboardScreen } from '../../src/components/KeyboardScreen';
import { LineIcon } from '../../src/components/LineIcon';
import { NameLine, useNewPerson } from '../../src/components/NameLine';
import { RollAvatar, toPeople, type Person, type Tape } from '../../src/components/people';
import { PersonTab } from '../../src/components/PeopleFilter';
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

/** Someone at home, with the two ways to join behind Invite while they haven't. */
function PersonRow({
  member,
  tape,
  family,
  open,
  onToggle,
}: {
  member: FamilyMember;
  tape: Tape;
  family: SyncResponse['family'];
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const link = usePersonLink(family, member.userId);
  const [sent, setSent] = useState(false);
  const { displayName: name, username, waiting } = member;
  const status = member.you
    ? t('family.you')
    : waiting
      ? t('family.notJoined')
      : username
        ? `@${username}`
        : t('family.joined');

  const send = async () => {
    if (!(await link.send())) return;
    setSent(true);
    onToggle();
  };
  return (
    <View style={styles.person}>
      <View style={styles.personRow}>
        <RollAvatar label={name} tape={tape} waiting={waiting} size={50} />
        <View style={ui.rowText}>
          <Text style={[styles.name, tallText(name, 18)]}>{name}</Text>
          <Text style={[type.meta, tallText(status, 14)]}>{status}</Text>
        </View>
        {waiting ? (
          <SmallButton
            tone={sent ? 'soft' : 'accent'}
            label={t(sent ? 'invite.sent' : 'invite.title')}
            onPress={onToggle}
          />
        ) : null}
      </View>
      {open && waiting ? (
        <InviteWays
          edged
          busy={link.busy}
          onLink={() => void send()}
          onUsername={() =>
            router.push({ pathname: '/family/login', params: { for: member.userId } })
          }
        />
      ) : null}
      <FormError message={link.failed ? t('invite.linkFailed') : null} />
    </View>
  );
}

function People({
  base,
  members,
  onNext,
}: {
  base: SyncResponse;
  members: FamilyMember[];
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const family = useFamily(base.family.id);
  const share = useShareInvite();
  const newPerson = useNewPerson(base.family.id, members);
  const [shared, setShared] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const token = family.data?.inviteToken;
  const people = toPeople(members);
  const alone = people.length === 1;

  const next = async () => {
    // A name that was typed but not added yet still counts.
    if (newPerson.hasName() && !(await newPerson.add())) return;
    Keyboard.dismiss();
    onNext();
  };
  const ready = !alone || shared || newPerson.typed;

  return (
    <>
      <StepBar step={2}>
        {ready ? null : <LinkButton label={t('action.skip')} onPress={onNext} />}
      </StepBar>
      <FormScroll style={styles.fill} contentStyle={styles.page}>
        <Title text={t('start.who')} />
        <View>
          {people.map(({ userId, tape }) => (
            <PersonRow
              key={userId}
              member={members.find((member) => member.userId === userId)!}
              tape={tape}
              family={base.family}
              open={open === userId}
              onToggle={() => {
                Keyboard.dismiss();
                setOpen(open === userId ? null : userId);
              }}
            />
          ))}
        </View>
        <NameLine
          {...newPerson.line}
          action={t('action.add')}
          onSubmit={(name) => void newPerson.add(name)}
        />
        {token && alone ? (
          <ActionRow
            label={t('invite.shareFamily')}
            onPress={() =>
              void share(base.family.name, token).then((sent) => {
                if (sent) setShared(true);
              })
            }
          />
        ) : null}
      </FormScroll>
      {ready ? (
        <View style={styles.footer}>
          <PillButton
            tone="accent"
            label={t('action.next')}
            busy={newPerson.line.busy}
            onPress={() => void next()}
          />
        </View>
      ) : null}
    </>
  );
}

function JobCard({
  id,
  tape,
  disabled,
  onPress,
}: {
  id: JobId;
  /** The tape of whose job it is, once it is picked. */
  tape: Tape | undefined;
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
      accessibilityState={{ checked: tape !== undefined, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.card, tape && { borderColor: tape.color }]}
    >
      <Drawing drawing={JOB_DRAWINGS[id]} size={52} />
      <View>
        <Text style={[styles.job, tallText(title, 16)]}>{title}</Text>
        <Text style={[type.meta, tallText(when, 14)]}>{when}</Text>
      </View>
      {tape ? (
        <View style={[styles.badge, { backgroundColor: tape.color }]}>
          <LineIcon name="check" size={18} color={tape.on} weight={3} />
        </View>
      ) : null}
    </Pressable>
  );
}

function Jobs({ people }: { people: Person[] }) {
  const { t } = useTranslation();
  const router = useRouter();
  const view = useDayView();
  const add = useAddWork();
  const [who, setWho] = useState(() => people.find((person) => person.you)!.userId);
  // Each job is one person's.
  const [picked, setPicked] = useState<Array<{ id: JobId; userId: string }>>([]);
  // Kept across tries, so that all of them are lit in the end.
  const [dueToday, setDueToday] = useState<string[]>([]);

  const finish = () => {
    const today = todayInSingapore();
    const due = [...dueToday];
    add.mutate(
      {
        inputs: picked.map(({ id, userId }) => jobWork(id, t(`job.${id}`), userId)),
        onSaved: (saved, index) => {
          if (nextDay(saved, today) === today) due.push(saved.key);
          setDueToday([...due]);
          setPicked((jobs) => jobs.filter(({ id }) => id !== picked[index]!.id));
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

  /** Theirs, theirs instead of someone else's, or nobody's again. */
  const toggle = (id: JobId) =>
    setPicked((jobs) => {
      const others = jobs.filter((job) => job.id !== id);
      const theirs = jobs.some((job) => job.id === id && job.userId === who);
      return theirs ? others : [...others, { id, userId: who }];
    });
  const tapeOf = (id: JobId) => {
    const job = picked.find((other) => other.id === id);
    return people.find((person) => person.userId === job?.userId)?.tape;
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
        {people.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.people}
            contentContainerStyle={styles.peopleRow}
          >
            {people.map((person) => (
              <PersonTab
                key={person.userId}
                name={person.you ? t('person.me') : person.name}
                label={person.name}
                tape={person.tape}
                waiting={person.waiting}
                on={person.userId === who}
                width={82}
                onPress={() => setWho(person.userId)}
              />
            ))}
          </ScrollView>
        ) : null}
        <View style={styles.cards}>
          {JOB_IDS.map((id) => (
            <JobCard
              key={id}
              id={id}
              tape={tapeOf(id)}
              disabled={add.isPending}
              onPress={() => toggle(id)}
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
  const members = useMembers(sync.data?.family.id);
  const [step, setStep] = useState<'people' | 'jobs'>('people');

  return (
    <KeyboardScreen>
      {!sync.data || !members.data ? (
        <StateView
          kind={sync.isError || members.isError ? 'error' : 'loading'}
          onRetry={() => void Promise.all([sync.refetch(), members.refetch()])}
        />
      ) : step === 'people' ? (
        <People base={sync.data} members={members.data} onNext={() => setStep('jobs')} />
      ) : (
        <Jobs people={toPeople(members.data)} />
      )}
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { gap: 18, paddingHorizontal: spacing.page, paddingTop: spacing.sm, paddingBottom: spacing.md },
  person: {
    gap: 12,
    paddingBottom: 12,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  personRow: { minHeight: 64, paddingTop: 12, flexDirection: 'row', alignItems: 'center', gap: 14 },
  // Runs on past the edges of the page.
  people: { flexGrow: 0, marginHorizontal: -spacing.page },
  peopleRow: { paddingHorizontal: 14 },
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
  },
  footer: { gap: 10, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
