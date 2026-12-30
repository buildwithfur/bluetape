import type { Page } from '@bluetape/core/contracts/pages';
import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { TextInput } from '../../src/components/TextInput';
import { Text } from '../../src/components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMembers, useSearch, useSync } from '../../src/api';
import { PillButton } from '../../src/components/form';
import { LineIcon } from '../../src/components/LineIcon';
import { NoteThumb } from '../../src/components/NoteThumb';
import { NOBODY_TAPE, RollAvatar, toPeople } from '../../src/components/people';
import { DishPhoto } from '../../src/components/RecipeList';
import { RoundButton, StateView, ui } from '../../src/components/ui';
import { dayAndDate, todayInSingapore } from '../../src/dates';
import { routineItem, taskItem, type WorkItem } from '../../src/day';
import { foundLine } from '../../src/notes';
import { useScheduleText } from '../../src/schedule';
import { plainText } from '../../src/text';
import { colors, fonts, spacing, type } from '../../src/theme';
import { closesKeyboard } from '../../src/keyboard';

const PAUSE_MS = 250;
const THUMB = 44;

/** What is being typed, once the typing pauses. */
function useSettled(text: string): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

function Group({ title, children }: { title: string; children: ReactNode[] }) {
  if (children.length === 0) return null;
  return (
    <View>
      <Text accessibilityRole="header" style={styles.group}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function Found({
  title,
  detail,
  picture,
  onOpen,
}: {
  title: string;
  detail: string;
  picture: ReactNode;
  onOpen: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onOpen} style={[ui.row, styles.row]}>
      {picture}
      <View style={ui.rowText}>
        <Text style={styles.title}>{title}</Text>
        {detail ? (
          <Text numberOfLines={1} style={styles.detail}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export default function SearchScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [text, setText] = useState('');
  const query = useSettled(text).trim();
  const search = useSearch(query);
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  const scheduleText = useScheduleText();
  const people = toPeople(members.data ?? []);
  const today = todayInSingapore();

  // The last answer stays up while the next one loads, but never under an empty field.
  const found = query && text.trim() ? search.data : undefined;
  const nothing =
    found !== undefined &&
    !search.isPlaceholderData &&
    [found.tasks, found.routines, found.items, found.rules, found.recipes].every(
      (group) => group.length === 0,
    );

  const work = (item: WorkItem) => {
    const person = people.find((row) => row.userId === item.assigneeId);
    const when = item.schedule
      ? scheduleText(item.schedule)
      : item.dueDate === today
        ? t('nav.today')
        : item.dueDate
          ? dayAndDate(item.dueDate, i18n.language)
          : null;
    const who = !person ? t('task.nobody') : person.you ? t('person.me') : person.name;
    return (
      <Found
        key={item.key}
        title={item.title}
        detail={[who, when].filter(Boolean).join(', ')}
        picture={
          <RollAvatar
            label={person?.name ?? '?'}
            tape={person?.tape ?? NOBODY_TAPE}
            waiting={person?.waiting}
            size={THUMB}
          />
        }
        onOpen={() =>
          router.push({ pathname: '/tasks/[id]', params: { id: item.id, kind: item.kind } })
        }
      />
    );
  };
  const page = (note: Page, picture: ReactNode, path: 'notes' | 'rules') => (
    <Found
      key={note.id}
      title={plainText(note.title)}
      detail={foundLine(note, query)}
      picture={picture}
      onOpen={() => router.push(`/${path}/${note.id}`)}
    />
  );

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <View style={styles.bar}>
        <RoundButton icon="back" label={t('action.back')} onPress={() => router.back()} />
        <View style={ui.rowText}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={t('search.title')}
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel={t('search.title')}
            autoFocus
            autoCorrect={false}
            maxLength={200}
            returnKeyType="search"
            style={[ui.input, styles.input]}
          />
          {text ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('search.clear')}
              onPress={() => setText('')}
              style={styles.clear}
            >
              <LineIcon name="close" color={colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} {...closesKeyboard}>
        {search.isError && text.trim() ? (
          <View style={styles.answer}>
            <Text accessibilityRole="alert" style={[styles.message, { color: colors.errorText }]}>
              {t('search.failed')}
            </Text>
            <PillButton
              tone="outline"
              label={t('action.retry')}
              busy={search.isFetching}
              onPress={() => void search.refetch()}
            />
          </View>
        ) : nothing ? (
          <View style={styles.answer}>
            <Text style={styles.message}>{t('search.none')}</Text>
            <PillButton
              tone="outline"
              label={t('search.newNote', { title: query })}
              onPress={() => router.push({ pathname: '/notes/new', params: { title: query } })}
            />
          </View>
        ) : found ? (
          <>
            <Group title={t('search.tasks')}>
              {[...found.tasks.map(taskItem), ...found.routines.map((row) => routineItem(row))].map(
                work,
              )}
            </Group>
            <Group title={t('nav.notes')}>
              {found.items.map((note) =>
                page(note, <NoteThumb note={note} size={THUMB} />, 'notes'),
              )}
            </Group>
            <Group title={t('rule.all')}>
              {found.rules.map((rule) => page(rule, <View style={styles.tape} />, 'rules'))}
            </Group>
            <Group title={t('meals.view.recipes')}>
              {found.recipes.map((recipe) => (
                <Found
                  key={recipe.id}
                  title={recipe.title}
                  detail={recipe.sourceName ?? recipe.sourceDomain}
                  picture={
                    <DishPhoto
                      fileId={recipe.sourceImageStorageId}
                      url={recipe.sourceImageUrl}
                      size={THUMB}
                    />
                  }
                  onOpen={() => router.push(`/recipes/${recipe.id}`)}
                />
              ))}
            </Group>
          </>
        ) : query && search.isPending ? (
          <StateView kind="loading" />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.page,
    paddingTop: 12,
    paddingBottom: 14,
  },
  input: { paddingRight: 52, fontFamily: fonts.sansSemiBold, fontSize: 18 },
  clear: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { gap: 22, paddingBottom: spacing.lg },
  group: { ...type.section, paddingHorizontal: spacing.page, paddingBottom: 4 },
  row: { minHeight: 64, gap: 14, paddingVertical: 8 },
  title: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 22, color: colors.ink },
  detail: { ...type.meta, fontSize: 15, lineHeight: 20 },
  tape: { width: THUMB, height: 30, backgroundColor: colors.kraft },
  answer: { alignItems: 'center', gap: spacing.page, padding: 40, paddingHorizontal: spacing.page },
  message: { ...type.body, fontSize: 17, lineHeight: 24, color: colors.textSecondary },
});
