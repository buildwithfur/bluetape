import type { Page } from '@bluetape/core/contracts/pages';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMembers, usePage, useRemovePage, useSavePage, useSync } from '../../../src/api';
import { AuthedImage } from '../../../src/components/AuthedImage';
import { DetailBar } from '../../../src/components/DetailBar';
import { FormError, SmallButton } from '../../../src/components/form';
import { LinkCards } from '../../../src/components/LinkCards';
import { NoteText } from '../../../src/components/NoteText';
import { ReadingButton, ReadingMenu } from '../../../src/components/ReadingLanguage';
import { DeleteRow, Rows, SwitchRow, ValueRow } from '../../../src/components/rows';
import { Tape } from '../../../src/components/Tape';
import { StateView, ui } from '../../../src/components/ui';
import { useReadPage } from '../../../src/reading';
import { plainText, tallText } from '../../../src/text';
import { colors, fonts, radius, spacing, type } from '../../../src/theme';

function PageDetail({ page: written }: { page: Page }) {
  const { t } = useTranslation();
  const router = useRouter();
  const sync = useSync();
  const members = useMembers(written.familyId);
  const { page, language } = useReadPage(written);
  const save = useSavePage();
  const remove = useRemovePage();

  const canEdit = sync.data !== undefined && sync.data.role !== 'user';
  const isRule = page.type === 'rule';
  const title = plainText(page.title);
  const author = members.data?.find((member) => member.userId === page.createdBy);
  const pinned = save.isPending
    ? (save.variables.pinnedToToday ?? false)
    : (page.pinnedToToday ?? false);

  return (
    <>
      <DetailBar
        right={
          <>
            <ReadingButton language={language} />
            {canEdit ? (
              <SmallButton
                label={t('action.edit')}
                onPress={() => router.push({ pathname: '/notes/edit', params: { id: page.id } })}
              />
            ) : null}
          </>
        }
      />
      <ScrollView>
        {isRule ? (
          <Tape color={colors.kraft} size="rule">
            <Text accessibilityRole="header" style={[styles.ruleTitle, tallText(title, 28)]}>
              {title}
            </Text>
          </Tape>
        ) : null}
        <View style={styles.content}>
          {page.photoId ? <AuthedImage fileId={page.photoId} style={styles.photo} /> : null}
          {isRule ? null : (
            <View>
              <Text accessibilityRole="header" style={[styles.title, tallText(title, 32)]}>
                {title}
              </Text>
              {page.location ? (
                <Text style={styles.location}>{plainText(page.location)}</Text>
              ) : null}
            </View>
          )}
          {page.content ? <NoteText source={page.content} /> : null}
          <LinkCards written={[written.content]} read={[page.content]} />
          <Rows>
            {isRule && canEdit ? (
              <SwitchRow
                label={t('rule.showOnToday')}
                value={pinned}
                onChange={(pinnedToToday) =>
                  save.mutate({
                    pageId: page.id,
                    type: 'rule',
                    title: written.title,
                    content: written.content,
                    pinnedToToday,
                  })
                }
              />
            ) : null}
            {author ? (
              <ValueRow
                label={t('task.addedBy')}
                value={author.you ? t('family.you') : author.displayName}
              />
            ) : null}
            {canEdit ? (
              <DeleteRow
                question={t('task.deleteConfirm', { title })}
                busy={remove.isPending}
                onDelete={() => remove.mutate(page.id, { onSuccess: () => router.back() })}
              />
            ) : null}
          </Rows>
          <FormError
            message={
              remove.isError
                ? t('common.deleteFailed')
                : save.isError
                  ? t('common.saveFailed')
                  : null
            }
          />
        </View>
      </ScrollView>
      <ReadingMenu language={language} />
    </>
  );
}

/** A note or a house rule. */
export default function PageScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const page = usePage(id);

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      {page.data ? (
        <PageDetail page={page.data} />
      ) : (
        <>
          <DetailBar />
          <StateView
            kind={page.isPending ? 'loading' : 'error'}
            message={page.isError ? t('page.loadFailed') : undefined}
            onRetry={() => void page.refetch()}
          />
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.md,
    paddingHorizontal: spacing.page,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  photo: { width: '100%', height: 200, borderRadius: radius.md },
  title: { ...type.largeTitle, fontSize: 32, lineHeight: 36 },
  ruleTitle: {
    flex: 1,
    paddingVertical: 6,
    fontFamily: fonts.display,
    fontSize: 28,
    lineHeight: 32,
    letterSpacing: -0.56,
    color: colors.ink,
  },
  location: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 17,
    lineHeight: 24,
    color: colors.textSecondary,
  },
});
