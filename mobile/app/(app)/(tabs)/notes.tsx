import type { Page, PageType } from '@bluetape/core/contracts/pages';
import { useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNotes, useRules, useSync } from '../../../src/api';
import { useBarRoom } from '../../../src/bar';
import { Segments } from '../../../src/components/Choices';
import { Empty } from '../../../src/components/Empty';
import { SmallButton } from '../../../src/components/form';
import { LitView, type Lit } from '../../../src/components/Lit';
import { NoteThumb } from '../../../src/components/NoteThumb';
import { RuleTape } from '../../../src/components/Tape';
import { PageHeader, RoundButton, StateView, ui } from '../../../src/components/ui';
import { noteLine } from '../../../src/notes';
import { useNotesView } from '../../../src/notesView';
import { useReadPages } from '../../../src/reading';
import { plainText, tallText } from '../../../src/text';
import { colors, fonts, spacing, type } from '../../../src/theme';

interface RowProps {
  page: Page;
  lit?: Lit;
  onOpen: () => void;
}

function NoteRow({ page, lit, onOpen }: RowProps) {
  const title = plainText(page.title);
  const line = noteLine(page);
  return (
    <LitView lit={lit} style={undefined}>
      <Pressable accessibilityRole="button" onPress={onOpen} style={[ui.row, styles.note]}>
        <NoteThumb note={page} />
        <View style={ui.rowText}>
          <Text numberOfLines={2} style={[styles.title, tallText(title, 17)]}>
            {title}
          </Text>
          {line ? (
            <Text numberOfLines={1} style={[styles.line, tallText(line, 15)]}>
              {line}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </LitView>
  );
}

function RuleRow({ page, lit, onOpen }: RowProps) {
  return (
    // The strip itself changes colour, torn end and all.
    <LitView lit={lit && { ...lit, color: 'transparent' }} style={styles.rule}>
      <Pressable accessibilityRole="button" onPress={onOpen}>
        <RuleTape
          title={plainText(page.title)}
          pin={page.pinnedToToday ? 'after' : undefined}
          lit={Boolean(lit)}
        />
      </Pressable>
    </LitView>
  );
}

export default function NotesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const room = useBarRoom();
  const { tab, showTab, lit, dim } = useNotesView();
  const sync = useSync();
  const queries: Record<PageType, ReturnType<typeof useNotes>> = {
    item: useNotes(),
    rule: useRules(),
  };
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const [refreshing, setRefreshing] = useState(false);

  const isNotes = tab === 'item';
  const shown = queries[tab];
  const pages = useReadPages(
    // A row shows a note's text only when it doesn't say where the thing is.
    (shown.data ?? []).map((page) =>
      isNotes && !page.location?.trim() ? page : { ...page, content: '' },
    ),
  );
  const base = isNotes ? '/notes' : '/rules';
  const canAdd = isNotes || (sync.data !== undefined && sync.data.role !== 'user');
  const Row = isNotes ? NoteRow : RuleRow;

  const onRefresh = async () => {
    setRefreshing(true);
    await shown.refetch();
    setRefreshing(false);
  };

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <PageHeader
        title={t('nav.notes')}
        right={
          <View style={styles.actions}>
            <RoundButton
              icon="search"
              label={t('search.title')}
              onPress={() => router.push('/search')}
            />
            {canAdd ? (
              <RoundButton
                icon="add"
                label={t(isNotes ? 'note.new' : 'rule.new')}
                onPress={() => router.push(`${base}/new`)}
              />
            ) : null}
          </View>
        }
      />
      <Segments
        options={[
          { value: 'item', label: t('nav.notes') },
          { value: 'rule', label: t('rule.all') },
        ]}
        value={tab}
        onChange={showTab}
      />

      <ScrollView
        ref={list}
        contentContainerStyle={[styles.list, { paddingBottom: room }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.textTertiary}
          />
        }
      >
        {!shown.data ? (
          <StateView
            kind={shown.isPending ? 'loading' : 'error'}
            onRetry={() => void shown.refetch()}
          />
        ) : shown.data.length === 0 ? (
          <Empty drawing="notes" title={t(isNotes ? 'note.empty' : 'rule.empty')}>
            {canAdd ? (
              <SmallButton
                tone="accent"
                label={t(isNotes ? 'note.add' : 'rule.add')}
                onPress={() => router.push(`${base}/new`)}
              />
            ) : null}
          </Empty>
        ) : (
          pages.map((page) => (
            <Row
              key={page.id}
              page={page}
              onOpen={() => router.push(`${base}/${page.id}`)}
              lit={
                page.id === lit
                  ? {
                      color: colors.accentGlow,
                      onShow: () => list.current?.scrollTo({ y: 0, animated: true }),
                      onEnd: dim,
                    }
                  : undefined
              }
            />
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: spacing.sm },
  list: { paddingTop: spacing.md },
  note: { minHeight: 84, gap: 14 },
  title: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 22, color: colors.ink },
  line: { ...type.meta, fontSize: 15, lineHeight: 20 },
  rule: { marginBottom: 12 },
});
