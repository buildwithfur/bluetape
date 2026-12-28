import { AppError } from '@bluetape/core/api';
import type { Page, PageType } from '@bluetape/core/contracts/pages';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSavePage } from '../api';
import { tidyNote, toggleMark } from '../notes';
import { useLinkedText } from '../linkedText';
import { useNotesView } from '../notesView';
import { colors, fonts, hairline, spacing, type } from '../theme';
import { Group } from './Choices';
import { Ask, FormError, ModalHeader, PillButton, SmallButton } from './form';
import { LinkPicker } from './LinkPicker';
import { PhotoField } from './PhotoField';
import type { UploadedPhoto } from '../photoUpload';
import { Rows, SwitchRow } from './rows';
import { ui } from './ui';
import { KeyboardScreen } from './KeyboardScreen';
import { FormScroll } from './FormScroll';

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
  const content = useLinkedText(page?.content ?? '', 100_000);
  const [photo, setPhoto] = useState<UploadedPhoto | null>(
    page?.photoId ? { photoId: page.photoId, thumbnailPhotoId: page.thumbnailPhotoId } : null,
  );
  const [pinned, setPinned] = useState(page?.pinnedToToday ?? false);
  const [uploading, setUploading] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const changed =
    uploading ||
    title !== (page?.title ?? firstTitle) ||
    location !== (page?.location ?? '') ||
    content.changed ||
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
    const next = toggleMark(content.text, content.cursor, style);
    content.replace(next.text, next.cursor);
  };

  const submit = async () => {
    try {
      const saved = await save.mutateAsync({
        pageId: page?.id,
        title: title.trim(),
        type: kind,
        content: content.stored(tidyNote),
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
    <KeyboardScreen>
      <ModalHeader title={t(heading)} leading onClose={close} />
      <FormScroll contentStyle={styles.form}>
        {content.asking ? null : (
          <Group label={t('page.title')}>
            <TextInput
              value={title}
              onChangeText={(text) => {
                setTitle(text);
                if (taken) save.reset();
              }}
              accessibilityLabel={t('page.title')}
              autoFocus={!page && !content.text}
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
        )}

        {isNote && !content.asking ? (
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
            {...content.input}
            accessibilityLabel={t('page.text')}
            multiline
            textAlignVertical="top"
            style={[ui.input, styles.text]}
          />
          <LinkPicker field={content} />
          {content.asking ? null : (
            <View style={styles.marks}>
              <SmallButton label={t('page.heading')} onPress={() => mark('heading')} />
              <SmallButton label={t('page.list')} onPress={() => mark('list')} />
            </View>
          )}
        </Group>

        {content.asking ? null : isNote ? (
          <PhotoField photo={photo} onChange={setPhoto} onBusy={setUploading} />
        ) : (
          <Rows>
            <SwitchRow label={t('rule.showOnToday')} value={pinned} onChange={setPinned} />
          </Rows>
        )}
      </FormScroll>

      {content.asking ? null : leaving ? (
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
    </KeyboardScreen>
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
