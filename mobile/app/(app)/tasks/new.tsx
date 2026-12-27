import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAddRoutine, useAddTask, useMembers, useSync } from '../../../src/api';
import { FormError, PillButton } from '../../../src/components/form';
import { PLAIN_TAPE, RollAvatar, toPeople } from '../../../src/components/people';
import { RoundButton } from '../../../src/components/ui';
import { formatTimeInSingapore, todayInSingapore } from '../../../src/dates';
import { clockParts, shiftTime } from '../../../src/day';
import { colors, fonts, radius, spacing, type } from '../../../src/theme';

type Repeat = 'once' | 'daily' | 'weekdays';

/** The next full hour, as a starting point for the time buttons. */
function nextHour(): string {
  return shiftTime(`${formatTimeInSingapore(Date.now()).slice(0, 2)}:00`, 60);
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

function Choices<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.choices}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[styles.choice, selected && styles.choiceSelected]}
          >
            <Text style={[styles.choiceText, selected && { color: colors.textOnAccent }]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function NewTaskScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  const addTask = useAddTask();
  const addRoutine = useAddRoutine();
  const [title, setTitle] = useState('');
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [timed, setTimed] = useState(false);
  const [time, setTime] = useState(nextHour);
  const [repeat, setRepeat] = useState<Repeat>('once');
  const [error, setError] = useState<string | null>(null);

  const people = toPeople(members.data ?? []);
  const canRepeat = sync.data ? sync.data.role !== 'user' : false;
  const busy = addTask.isPending || addRoutine.isPending;
  const clock = clockParts(time);
  const assignee = people.find((person) => person.userId === assigneeId);
  const addLabel = !assignee
    ? t('action.add')
    : assignee.you
      ? t('task.addToMine')
      : t('task.addToPerson', { name: assignee.name });

  const save = async () => {
    if (busy) return;
    if (!title.trim()) {
      setError(t('task.titleRequired'));
      return;
    }
    setError(null);
    const work = { title: title.trim(), assigneeId, timeOfDay: timed ? time : null };
    try {
      if (repeat === 'once') await addTask.mutateAsync({ ...work, dueDate: todayInSingapore() });
      else await addRoutine.mutateAsync({ ...work, frequency: repeat });
      router.back();
    } catch {
      setError(t('task.saveFailed'));
    }
  };

  return (
    <SafeAreaView style={styles.fill}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>
            {t('task.add')}
          </Text>
          <RoundButton icon="close" label={t('action.close')} onPress={() => router.back()} />
        </View>

        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <Group label={t('task.title')}>
            <TextInput
              value={title}
              onChangeText={(value) => {
                setTitle(value);
                setError(null);
              }}
              accessibilityLabel={t('task.title')}
              autoFocus
              maxLength={200}
              returnKeyType="done"
              style={styles.input}
            />
          </Group>

          <Group label={t('task.who')}>
            <View style={styles.people}>
              {[
                { userId: null, name: t('task.anyone'), you: false, tape: PLAIN_TAPE },
                ...people,
              ].map((person) => {
                const selected = person.userId === assigneeId;
                return (
                  <Pressable
                    key={person.userId ?? 'anyone'}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={person.name}
                    onPress={() => setAssigneeId(person.userId)}
                    style={[styles.person, selected && styles.personSelected]}
                  >
                    <RollAvatar
                      label={person.userId ? person.name : '•'}
                      tape={person.tape}
                      size={42}
                    />
                    <Text numberOfLines={2} style={styles.personName}>
                      {person.you ? t('family.you') : person.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Group>

          <Group label={t('task.when')}>
            <Choices
              value={timed ? 'timed' : 'any'}
              onChange={(value) => setTimed(value === 'timed')}
              options={[
                { value: 'any', label: t('today.anyTime') },
                { value: 'timed', label: t('task.atTime') },
              ]}
            />
            {timed ? (
              <View style={styles.timeRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('task.earlier')}
                  onPress={() => setTime((value) => shiftTime(value, -15))}
                  style={styles.round}
                >
                  <Ionicons name="remove" size={24} color={colors.ink} />
                </Pressable>
                <Text accessibilityLiveRegion="polite" style={styles.time}>
                  {clock.clock}
                  <Text style={styles.half}> {clock.half}</Text>
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('task.later')}
                  onPress={() => setTime((value) => shiftTime(value, 15))}
                  style={styles.round}
                >
                  <Ionicons name="add" size={24} color={colors.ink} />
                </Pressable>
              </View>
            ) : null}
          </Group>

          {canRepeat ? (
            <Group label={t('task.repeat')}>
              <Choices
                value={repeat}
                onChange={setRepeat}
                options={[
                  { value: 'once', label: t('task.once') },
                  { value: 'daily', label: t('task.everyDay') },
                  { value: 'weekdays', label: t('routine.section.weekdays') },
                ]}
              />
            </Group>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <FormError message={error} />
          <PillButton tone="accent" label={addLabel} busy={busy} onPress={() => void save()} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.page,
    paddingTop: spacing.md,
  },
  title: { ...type.largeTitle, fontSize: 30, lineHeight: 36 },
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.backgroundAlt,
  },
  form: { gap: spacing.page, paddingHorizontal: spacing.page, paddingVertical: 14 },
  group: { gap: spacing.sm },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  input: {
    minHeight: 54,
    paddingHorizontal: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.outline,
    borderRadius: 14,
    fontFamily: fonts.sansSemiBold,
    fontSize: 18,
    color: colors.ink,
  },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  person: {
    flexGrow: 1,
    flexBasis: '22%',
    maxWidth: '25%',
    minHeight: 88,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  personSelected: { borderColor: colors.ink },
  personName: { fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 19, color: colors.ink, textAlign: 'center' },
  choices: { flexDirection: 'row', gap: spacing.sm },
  choice: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  choiceSelected: { borderColor: colors.ink, backgroundColor: colors.ink },
  choiceText: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.ink,
    textAlign: 'center',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  time: {
    fontFamily: fonts.display,
    fontSize: 46,
    lineHeight: 52,
    letterSpacing: -1.4,
    color: colors.ink,
  },
  half: { fontSize: 20, letterSpacing: 0 },
  footer: { gap: spacing.sm, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
