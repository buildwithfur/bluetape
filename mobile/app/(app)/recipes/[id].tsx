import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAddRecipeToShopping, useRecipe } from '../../../src/api';
import { AuthedImage } from '../../../src/components/AuthedImage';
import { DetailBar } from '../../../src/components/DetailBar';
import { PrimaryButton, StateView } from '../../../src/components/ui';
import { colors, hairline, radius, spacing, type } from '../../../src/theme';

const SOURCE_LABEL: Record<string, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  website: 'Web',
};

export default function RecipeDetailScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const recipe = useRecipe(id);
  const addToShopping = useAddRecipeToShopping();
  const insets = useSafeAreaInsets();
  const [imageFailed, setImageFailed] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const addAll = async () => {
    if (!recipe.data) return;
    setMessage(null);
    try {
      const created = await addToShopping.mutateAsync(recipe.data);
      setMessage(`Added ${created.length} ${created.length === 1 ? 'item' : 'items'} to Shopping.`);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : t('recipe.addToCartFailed'));
    }
  };

  const detail = recipe.data;

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <DetailBar
        title="Recipe"
        right={
          detail ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open original source"
              onPress={() => void Linking.openURL(detail.recipe.sourceUrl)}
              style={styles.topAction}
            >
              <Ionicons name="open-outline" size={19} color={colors.ink} />
            </Pressable>
          ) : null
        }
      />

      {recipe.isPending ? (
        <StateView kind="loading" />
      ) : recipe.isError || !detail ? (
        <StateView
          kind="error"
          message={recipe.error instanceof Error ? recipe.error.message : t('recipe.loadFailed')}
          onRetry={() => void recipe.refetch()}
        />
      ) : (
        <>
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: 110 + insets.bottom }]}
          >
            {detail.recipe.sourceImageStorageId ? (
              <AuthedImage fileId={detail.recipe.sourceImageStorageId} style={styles.hero} />
            ) : detail.recipe.sourceImageUrl && !imageFailed ? (
              <Image
                source={{ uri: detail.recipe.sourceImageUrl }}
                style={styles.hero}
                resizeMode="cover"
                onError={() => setImageFailed(true)}
              />
            ) : (
              <View style={[styles.hero, styles.heroPlaceholder]}>
                <Ionicons name="restaurant-outline" size={26} color={colors.textTertiary} />
              </View>
            )}

            <View style={styles.sourcePill}>
              <Text style={styles.sourcePillText}>
                {SOURCE_LABEL[detail.recipe.sourceType] ?? detail.recipe.sourceType}
                {detail.recipe.sourceName ? ` · ${detail.recipe.sourceName}` : ''}
              </Text>
            </View>

            <Text accessibilityRole="header" style={styles.title}>
              {detail.recipe.title}
            </Text>
            <Text style={styles.meta}>
              {detail.recipe.ingredientCount} ingredients · {detail.recipe.stepCount} steps
            </Text>

            {detail.recipe.notes ? <Text style={styles.notes}>{detail.recipe.notes}</Text> : null}

            {detail.sections.length === 0 ? (
              <Text style={styles.emptyBody}>No ingredients or steps</Text>
            ) : (
              detail.sections.map((section, sectionIndex) => (
                <View key={`${section.name}-${sectionIndex}`} style={styles.section}>
                  <View style={styles.hairline} />
                  {section.name ? <Text style={styles.sectionTitle}>{section.name}</Text> : null}

                  {section.ingredients.length > 0 ? (
                    <>
                      <Text style={styles.label}>Ingredients</Text>
                      {section.ingredients.map((ingredient) => (
                        <View key={ingredient.id} style={styles.ingredientRow}>
                          <View style={styles.dot} />
                          <Text style={styles.ingredientText}>{ingredient.text}</Text>
                        </View>
                      ))}
                    </>
                  ) : null}

                  {section.steps.length > 0 ? (
                    <>
                      <Text style={styles.label}>Method</Text>
                      {section.steps.map((step, stepIndex) => (
                        <View key={step.id} style={styles.stepRow}>
                          <View style={styles.stepNumber}>
                            <Text style={styles.stepNumberText}>{stepIndex + 1}</Text>
                          </View>
                          <Text style={styles.stepText}>{step.text}</Text>
                        </View>
                      ))}
                    </>
                  ) : null}
                </View>
              ))
            )}

            {detail.recipe.sourceUrl ? (
              <Pressable
                accessibilityRole="link"
                onPress={() => void Linking.openURL(detail.recipe.sourceUrl)}
                style={styles.openSource}
              >
                <Ionicons name="link-outline" size={16} color={colors.ink700} />
                <Text style={styles.openSourceText}>Open original</Text>
              </Pressable>
            ) : null}

            {message ? <Text style={styles.message}>{message}</Text> : null}
          </ScrollView>

          <View style={[styles.ctaBar, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
            <PrimaryButton
              label={addToShopping.isPending ? 'Adding…' : 'Add to shopping list'}
              onPress={addAll}
              loading={addToShopping.isPending}
            />
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  topAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.page, paddingTop: spacing.md },
  hero: { width: '100%', aspectRatio: 16 / 10, borderRadius: radius.md, backgroundColor: colors.backgroundAlt },
  heroPlaceholder: { alignItems: 'center', justifyContent: 'center', borderWidth: hairline, borderColor: colors.borderSubtle },
  sourcePill: {
    alignSelf: 'flex-start',
    marginTop: spacing.md,
    backgroundColor: colors.backgroundAlt,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  sourcePillText: { ...type.meta, color: colors.ink700, letterSpacing: 0.5, textTransform: 'uppercase' },
  title: { ...type.title, fontSize: 30, lineHeight: 35, marginTop: spacing.md },
  meta: { ...type.meta, marginTop: 8 },
  notes: { ...type.body, marginTop: spacing.md, color: colors.textSecondary },
  emptyBody: { ...type.body, color: colors.textTertiary, marginTop: spacing.lg },
  section: { marginTop: spacing.lg },
  hairline: { height: hairline, backgroundColor: colors.borderSubtle },
  sectionTitle: { ...type.title, fontSize: 20, marginTop: spacing.md },
  label: { ...type.section, marginTop: spacing.lg, marginBottom: 4 },
  ingredientRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 9, borderBottomWidth: hairline, borderBottomColor: colors.borderSubtle },
  dot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: colors.accentSoft, marginTop: 8 },
  ingredientText: { ...type.body, flex: 1 },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 9 },
  stepNumber: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.backgroundAlt, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepNumberText: { ...type.meta, color: colors.ink, fontSize: 10.5 },
  stepText: { ...type.body, flex: 1, fontSize: 14.5, lineHeight: 22 },
  openSource: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, marginTop: spacing.lg },
  openSourceText: { ...type.meta, color: colors.ink700, fontSize: 12.5 },
  message: { ...type.meta, color: colors.textSecondary, marginTop: spacing.sm },
  ctaBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.page,
    paddingTop: spacing.md,
    backgroundColor: colors.background,
    borderTopWidth: hairline,
    borderTopColor: colors.borderSubtle,
  },
});
