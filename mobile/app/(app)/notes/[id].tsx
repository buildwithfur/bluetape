import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePage } from '../../../src/api';
import { AuthedImage } from '../../../src/components/AuthedImage';
import { DetailBar } from '../../../src/components/DetailBar';
import { StateView, ui } from '../../../src/components/ui';
import { shortDate, todayInSingapore } from '../../../src/dates';
import { plainText } from '../../../src/text';
import { colors, fonts, radius, spacing, type } from '../../../src/theme';

/** A note or a house rule. */
export default function PageScreen() {
  const { t, i18n } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const page = usePage(id);
  const content = page.data ? plainText(page.data.content).trim() : '';

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar title={page.data ? plainText(page.data.title) : ''} />
      {!page.data ? (
        <StateView
          kind={page.isPending ? 'loading' : 'error'}
          message={page.isError ? t('page.loadFailed') : undefined}
          onRetry={() => void page.refetch()}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {page.data.photoId ? (
            <AuthedImage fileId={page.data.photoId} style={styles.photo} />
          ) : null}
          {page.data.location ? (
            <Text style={styles.location}>{plainText(page.data.location)}</Text>
          ) : null}
          {content ? <Text style={styles.body}>{content}</Text> : null}
          <Text style={type.meta}>
            {t('page.updated', {
              date: shortDate(todayInSingapore(new Date(page.data.updatedAt)), i18n.language),
            })}
          </Text>
        </ScrollView>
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
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md },
  location: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 23, color: colors.ink },
  body: { ...type.body, fontSize: 17, lineHeight: 25 },
});
