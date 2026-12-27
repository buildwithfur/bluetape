import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNotes } from '../../../src/api';
import { AuthedImage } from '../../../src/components/AuthedImage';
import { PageHeader, StateView, ui } from '../../../src/components/ui';
import { formatShortDateInSingapore } from '../../../src/dates';
import { colors, hairline, radius, spacing, type } from '../../../src/theme';

export default function NotesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const notes = useNotes();
  const { width } = useWindowDimensions();
  const [refreshing, setRefreshing] = useState(false);

  const gap = spacing.gutter;
  const columns = width >= 900 ? 4 : width >= 600 ? 3 : 2;
  const tileWidth = (width - spacing.page * 2 - gap * (columns - 1)) / columns;

  const onRefresh = async () => {
    setRefreshing(true);
    await notes.refetch();
    setRefreshing(false);
  };

  const plus = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Add a note"
      onPress={() => router.push('/notes/new')}
      style={styles.plusButton}
    >
      <Ionicons name="add" size={20} color={colors.accentText} />
    </Pressable>
  );

  if (notes.isPending) {
    return (
      <SafeAreaView edges={['top']} style={ui.screen}>
        <View style={ui.content}>
          <PageHeader title={t('nav.notes', { defaultValue: 'Notes' })} />
          <StateView kind="loading" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textTertiary} />
        }
      >
        <PageHeader
          kicker="Household reference"
          title={t('nav.notes', { defaultValue: 'Notes' })}
          subtitle={
            notes.data
              ? notes.data.length === 1
                ? '1 note'
                : `${notes.data.length} notes`
              : undefined
          }
          right={plus}
        />

        {notes.isError ? (
          <StateView
            kind="error"
            message={notes.error instanceof Error ? notes.error.message : undefined}
            onRetry={() => void notes.refetch()}
          />
        ) : !notes.data || notes.data.length === 0 ? (
          <View style={styles.emptyWrap}>
            <StateView kind="empty" message="No household notes yet." />
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/notes/new')}
              style={styles.emptyAdd}
            >
              <Ionicons name="add" size={16} color={colors.accentText} />
              <Text style={styles.emptyAddText}>Add a note</Text>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.grid, { gap }]}>
            {notes.data.map((note) => {
              const photoId = note.thumbnailPhotoId ?? note.photoId;
              const isLocalScript = note.titleLocale === 'my';
              return (
                <Pressable
                  key={note.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Open note ${note.title}`}
                  onPress={() => router.push(`/notes/${note.id}`)}
                  style={{ width: tileWidth }}
                >
                  <AuthedImage
                    fileId={photoId}
                    style={[styles.photo, { width: tileWidth, height: (tileWidth * 3) / 4 }]}
                  />
                  <Text
                    numberOfLines={2}
                    style={[
                      styles.tileTitle,
                      isLocalScript && styles.localTitle,
                    ]}
                  >
                    {note.title}
                  </Text>
                  <Text style={styles.tileMeta}>
                    {formatShortDateInSingapore(note.updatedAt)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.page, paddingBottom: spacing.xxl },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  photo: { borderRadius: radius.md },
  tileTitle: {
    fontFamily: type.rowTitle.fontFamily,
    fontSize: 14,
    lineHeight: 19,
    color: colors.ink,
    marginTop: 7,
  },
  localTitle: { fontFamily: type.body.fontFamily, fontSize: 16, lineHeight: 23 },
  tileMeta: { ...type.meta, fontSize: 10.5, color: colors.textTertiary, marginTop: 2 },
  plusButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: hairline,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: { paddingTop: spacing.lg, alignItems: 'center' },
  emptyAdd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  emptyAddText: { ...type.meta, color: colors.accentText, fontSize: 12.5 },
});
