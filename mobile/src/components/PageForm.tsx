import { AppError } from '@bluetape/core/api';
import type { Page, PageType } from '@bluetape/core/contracts/pages';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSavePage } from '../api';
import { tidyNote, toggleMark } from '../notes';
import { useNotesView } from '../notesView';
import { colors, fonts, hairline, spacing, type } from '../theme';
import { Group } from './Choices';
import { Ask, FormError, ModalHeader, PillButton, SmallButton } from './form';
import { PhotoField, type NotePhoto } from './PhotoField';
import { Rows, SwitchRow } from './rows';
import { ui } from './ui';
import { closesKeyboard } from '../keyboard';

/** Which kind already has the title, when that is why saving failed. */
function takenBy(error: unknown): PageType | null {
  if (!(error instanceof AppError) || error.code !== 'conflict') return null;
  return (error.details as { type?: PageType } | undefined)?.type ?? 'item';
}

/** Adds a note or house rule, or changes `page`. */
export function PageForm({
  page,
  type: kind,
  title: firstTitle = '',
}: {
  page?: Page;
  type: PageType;
  title?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const view = useNotesView();
  const save = useSavePage();
  const isNote = kind === 'item';

  const [title, setTitle] = useState(page?.title ?? firstTitle);
  const [location, setLocation] = useState(page?.location ?? '');
  const [content, setContent] = useState(page?.content ?? '');
  const [photo, setPhoto] = useState<NotePhoto | null>(
    page?.photoId ? { photoId: page.photoId, thumbnailPhotoId: page.thumbnailPhotoId } : null,
  );
  const [pinned, setPinned] = useState(page?.pinnedToToday ?? false);
  const [cursor, setCursor] = useState(content.length);
  /** Set for one render, to put the cursor back after a mark is added. */
  const [moveTo, setMoveTo] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const changed =
    uploading ||
    title !== (page?.title ?? firstTitle) ||
    location !== (page?.location ?? '') ||
    content !== (page?.content ?? '') ||
    (photo?.photoId ?? null) !== (page?.photoId ?? null) ||
    pinned !== (page?.pinnedToToday ?? false);

  const close = () => (changed ? setLeaving(true) : router.back());

  useEffect(() => {
    if (!changed) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setLeaving(true);
      return true;
    });
    return () => back.remove();
  }, [changed]);

  const mark = (style: 'heading' | 'list') => {
    const next = toggleMark(content, cursor, style);
    setContent(next.text);
    setCursor(next.cursor);
    setMoveTo(next.cursor);
  };

  const submit = async () => {
    try {
      const saved = await save.mutateAsync({
        pageId: page?.id,
        title: title.trim(),
        type: kind,
        content: tidyNote(content),
        ...(isNote
          ? {
              location: location.trim() || null,
              photoId: photo?.photoId ?? null,
              thumbnailPhotoId: photo?.thumbnailPhotoId ?? null,
            }
          : { pinnedToToday: pinned }),
      });
      if (page) {
        router.back();
      } else {
        view.land(saved.id, kind);
        router.dismissTo('/notes');
      }
    } catch {
      // The failure shows beside what caused it, with the text still there.
    }
  };

  const taken = takenBy(save.error);
  const failed = save.isError && !taken;
  const heading = isNote ? (page ? 'note.edit' : 'note.new') : page ? 'rule.edit' : 'rule.new';

  return (
    <SafeAreaView style={ui.screen}>
      <KeyboardAvoidingView
        style={ui.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ModalHeader title={t(heading)} leading onClose={close} />
        <ScrollView contentContainerStyle={styles.form} {...closesKeyboard}>
          <Group label={t('page.title')}>
            <TextInput
              value={title}
              onChangeText={(text) => {
                setTitle(text);
                if (taken) save.reset();
              }}
              accessibilityLabel={t('page.title')}
              autoFocus={!page}
              maxLength={200}
              returnKeyType="done"
              style={[ui.input, styles.short]}
            />
            {taken ? (
              <Text accessibilityRole="alert" style={styles.taken}>
                {t(taken === 'rule' ? 'rule.nameTaken' : 'note.nameTaken')}
              </Text>
            ) : null}
          </Group>

          {isNote ? (
            <Group label={t('note.where')}>
              <TextInput
                value={location}
                onChangeText={setLocation}
                accessibilityLabel={t('note.where')}
                maxLength={500}
                returnKeyType="done"
                style={[ui.input, styles.short]}
              />
            </Group>
          ) : null}

          <Group label={t('page.text')}>
            <TextInput
              value={content}
              onChangeText={setContent}
              selection={moveTo === null ? undefined : { start: moveTo, end: moveTo }}
              onSelectionChange={({ nativeEvent }) => {
                setCursor(nativeEvent.selection.start);
                setMoveTo(null);
              }}
              accessibilityLabel={t('page.text')}
              multiline
              maxLength={100_000}
              textAlignVertical="top"
              style={[ui.input, styles.text]}
            />
            <View style={styles.marks}>
              <SmallButton label={t('page.heading')} onPress={() => mark('heading')} />
              <SmallButton label={t('page.list')} onPress={() => mark('list')} />
            </View>
          </Group>

          {isNote ? (
            <PhotoField photo={photo} onChange={setPhoto} onBusy={setUploading} />
          ) : (
            <Rows>
              <SwitchRow label={t('rule.showOnToday')} value={pinned} onChange={setPinned} />
            </Rows>
          )}
        </ScrollView>

        {leaving ? (
          <View style={[styles.footer, styles.leaving]}>
            <Ask
              question={t('page.discardConfirm')}
              confirm={t('action.discard')}
              onKeep={() => setLeaving(false)}
              onConfirm={() => router.back()}
            />
          </View>
        ) : (
          <View style={styles.footer}>
            <FormError message={failed ? t('common.saveFailed') : null} />
            <PillButton
              tone="accent"
              label={t(failed ? 'action.retry' : 'action.save')}
              disabled={!title.trim() || uploading}
              busy={save.isPending}
              onPress={() => void submit()}
            />
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  form: { gap: 18, paddingHorizontal: spacing.page, paddingVertical: 12 },
  short: { minHeight: 54, fontFamily: fonts.sansSemiBold, fontSize: 18 },
  taken: { ...type.button, fontSize: 15, lineHeight: 20, color: colors.errorText },
  text: { minHeight: 198, paddingVertical: 12, lineHeight: 25 },
  marks: { flexDirection: 'row', gap: spacing.sm },
  footer: { gap: spacing.sm, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
  leaving: { paddingTop: 14, borderTopWidth: hairline, borderTopColor: colors.border },
});
