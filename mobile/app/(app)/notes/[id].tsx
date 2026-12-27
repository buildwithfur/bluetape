import { useTranslation } from 'react-i18next';
import { useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePage } from '../../../src/api';
import { AuthedImage } from '../../../src/components/AuthedImage';
import { DetailBar } from '../../../src/components/DetailBar';
import { StateView } from '../../../src/components/ui';
import { formatShortDateInSingapore } from '../../../src/dates';
import { colors, radius, spacing, type } from '../../../src/theme';

export default function NoteDetailScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const page = usePage(id);

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <DetailBar title={page.data?.type === 'rule' ? 'Rule' : 'Note'} />
      {page.isPending ? (
        <StateView kind="loading" />
      ) : page.isError || !page.data ? (
        <StateView
          kind="error"
          message={page.error instanceof Error ? page.error.message : t('page.loadFailed')}
          onRetry={() => void page.refetch()}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {page.data.photoId ? (
            <AuthedImage fileId={page.data.photoId} style={styles.photo} />
          ) : (
            <View style={[styles.photo, styles.placeholder]} />
          )}
          <Text style={styles.kicker}>{page.data.type === 'rule' ? 'Household rule' : 'Household note'}</Text>
          <Text accessibilityRole="header" style={styles.title}>
            {page.data.title}
          </Text>
          <Text style={styles.meta}>
            Updated {formatShortDateInSingapore(page.data.updatedAt)}
            {page.data.location ? ` · ${page.data.location}` : ''}
          </Text>
          <View style={styles.body}>
            {page.data.content.trim().length === 0 ? (
              <Text style={styles.emptyBody}>No details</Text>
            ) : (
              page.data.content.split(/\n{2,}/).map((paragraph, index) => (
                <Text key={index} style={styles.paragraph}>
                  {paragraph}
                </Text>
              ))
            )}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.page, paddingTop: spacing.md, paddingBottom: spacing.xxl },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, marginBottom: spacing.lg },
  placeholder: { backgroundColor: colors.backgroundAlt, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderSubtle },
  kicker: { ...type.section, marginBottom: 6 },
  title: { ...type.title, fontSize: 28, lineHeight: 33 },
  meta: { ...type.meta, marginTop: 8 },
  body: { marginTop: spacing.lg, gap: spacing.md },
  paragraph: { ...type.body, fontSize: 15.5, lineHeight: 25 },
  emptyBody: { ...type.body, color: colors.textTertiary },
});
