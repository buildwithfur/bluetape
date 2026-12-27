import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Page } from '@bluetape/core/contracts';
import { useNotes, useRules } from '../../../src/api';
import { AuthedImage } from '../../../src/components/AuthedImage';
import { LineIcon } from '../../../src/components/LineIcon';
import { RuleTape } from '../../../src/components/Tape';
import { PageHeader, RoundButton, StateView, ui } from '../../../src/components/ui';
import { noteLine, searchNotes } from '../../../src/notes';
import { plainText } from '../../../src/text';
import { colors, fonts, spacing, type } from '../../../src/theme';

const TILES = [
  { color: colors.tapeYellow, on: colors.ink },
  { color: colors.accentSoft, on: colors.ink },
  { color: colors.tapeCoral, on: colors.ink },
  { color: colors.tapeTeal, on: colors.textOnAccent },
];

function NoteRow({ note, index, onOpen }: { note: Page; index: number; onOpen: () => void }) {
  const photoId = note.thumbnailPhotoId ?? note.photoId;
  const tile = TILES[index % TILES.length]!;
  const line = noteLine(note);
  return (
    <Pressable accessibilityRole="button" onPress={onOpen} style={[ui.row, styles.row]}>
      {photoId ? (
        <AuthedImage fileId={photoId} style={styles.tile} />
      ) : (
        <View style={[styles.tile, { backgroundColor: tile.color }]}>
          <LineIcon name="notes" size={28} color={tile.on} />
        </View>
      )}
      <View style={ui.rowText}>
        <Text numberOfLines={2} style={styles.title}>
          {plainText(note.title)}
        </Text>
        {line ? (
          <Text numberOfLines={1} style={styles.line}>
            {line}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export default function NotesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const notes = useNotes();
  const rules = useRules();
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const found = searchNotes(notes.data ?? [], query);
  const pinned = searchNotes(
    (rules.data ?? []).filter((rule) => rule.pinnedToToday),
    query,
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([notes.refetch(), rules.refetch()]);
    setRefreshing(false);
  };

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <PageHeader
        title={t('nav.notes')}
        right={
          <RoundButton icon="add" label={t('note.new')} onPress={() => router.push('/notes/new')} />
        }
      />
      <View style={styles.search}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('note.search')}
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel={t('note.search')}
          autoCorrect={false}
          returnKeyType="search"
          style={[ui.input, styles.searchInput]}
        />
        <View pointerEvents="none" style={styles.searchIcon}>
          <LineIcon name="search" color={colors.textSecondary} />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.textTertiary}
          />
        }
      >
        {pinned.map((rule) => (
          <Pressable
            key={rule.id}
            accessibilityRole="button"
            onPress={() => router.push(`/rules/${rule.id}`)}
            style={styles.rule}
          >
            <RuleTape title={plainText(rule.title)} label={t('rule.house')} />
          </Pressable>
        ))}
        {!notes.data ? (
          <StateView
            kind={notes.isPending ? 'loading' : 'error'}
            onRetry={() => void notes.refetch()}
          />
        ) : found.length === 0 ? (
          <StateView
            kind="empty"
            message={t(notes.data.length === 0 ? 'note.empty' : 'note.noMatches')}
          />
        ) : (
          found.map((note, index) => (
            <NoteRow
              key={note.id}
              note={note}
              index={index}
              onOpen={() => router.push(`/notes/${note.id}`)}
            />
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  search: { marginHorizontal: spacing.page },
  searchInput: { paddingLeft: 46 },
  searchIcon: { position: 'absolute', left: 14, top: 15 },
  list: { paddingTop: spacing.sm, paddingBottom: spacing.xl },
  rule: { marginTop: spacing.sm, marginBottom: spacing.sm },
  row: { minHeight: 84, gap: 14 },
  tile: { width: 60, height: 60, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 22, color: colors.ink },
  line: { ...type.meta, fontSize: 15, lineHeight: 20 },
});
