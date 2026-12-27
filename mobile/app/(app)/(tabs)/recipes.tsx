import Ionicons from '@expo/vector-icons/Ionicons';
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRecipes } from '../../../src/api';
import { AuthedImage } from '../../../src/components/AuthedImage';
import { PageHeader, StateView, ui } from '../../../src/components/ui';
import { colors, hairline, radius, spacing, type } from '../../../src/theme';

const SOURCE_LABEL: Record<string, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  website: 'Web',
};

export default function RecipesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const recipes = useRecipes();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await recipes.refetch();
    setRefreshing(false);
  };

  if (recipes.isPending) {
    return (
      <SafeAreaView edges={['top']} style={ui.screen}>
        <View style={ui.content}>
          <PageHeader title={t('nav.recipes', { defaultValue: 'Recipes' })} />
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
          kicker="Family kitchen"
          title={t('nav.recipes', { defaultValue: 'Recipes' })}
          subtitle={
            recipes.data
              ? recipes.data.length === 1
                ? '1 recipe'
                : `${recipes.data.length} recipes`
              : undefined
          }
        />

        {recipes.isError ? (
          <StateView
            kind="error"
            message={recipes.error instanceof Error ? recipes.error.message : undefined}
            onRetry={() => void recipes.refetch()}
          />
        ) : !recipes.data || recipes.data.length === 0 ? (
          <StateView kind="empty" message="No recipes" />
        ) : (
          recipes.data.map((recipe, index) => (
            <View key={recipe.id}>
              {index > 0 ? <View style={styles.hairline} /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open recipe ${recipe.title}`}
                onPress={() => router.push(`/recipes/${recipe.id}`)}
                style={styles.row}
              >
                {recipe.sourceImageStorageId ? (
                  <AuthedImage fileId={recipe.sourceImageStorageId} style={styles.thumb} />
                ) : (
                  <View style={[styles.thumb, styles.thumbPlaceholder]}>
                    <Ionicons name="restaurant-outline" size={20} color={colors.textTertiary} />
                  </View>
                )}
                <View style={styles.rowText}>
                  <Text numberOfLines={2} style={type.rowTitle}>
                    {recipe.title}
                  </Text>
                  <Text numberOfLines={1} style={styles.source}>
                    {SOURCE_LABEL[recipe.sourceType] ?? recipe.sourceType}
                    {recipe.sourceName ? ` · ${recipe.sourceName}` : ` · ${recipe.sourceDomain}`}
                  </Text>
                  <Text style={styles.meta}>
                    {recipe.ingredientCount} ingredients · {recipe.stepCount} steps
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textDisabled} />
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.page, paddingBottom: spacing.xxl },
  row: { minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  thumb: { width: 62, height: 62, borderRadius: radius.xs },
  thumbPlaceholder: {
    backgroundColor: colors.backgroundAlt,
    borderWidth: hairline,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, minWidth: 0, gap: 3 },
  source: { ...type.meta, color: colors.ink700, letterSpacing: 0.5, textTransform: 'uppercase' },
  meta: { ...type.meta, color: colors.textTertiary },
  hairline: { height: hairline, backgroundColor: colors.borderSubtle, marginLeft: 74 },
});
