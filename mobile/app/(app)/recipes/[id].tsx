import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Recipe } from '@bluetape/core/contracts';
import { useAddRecipeToShopping, useRecipe } from '../../../src/api';
import { AuthedImage } from '../../../src/components/AuthedImage';
import { PillButton } from '../../../src/components/form';
import { LineIcon } from '../../../src/components/LineIcon';
import { RoundButton, StateView, ui } from '../../../src/components/ui';
import { colors, fonts, hairline, spacing, type } from '../../../src/theme';

function Photo({ recipe }: { recipe?: Recipe }) {
  const [failed, setFailed] = useState(false);
  if (recipe?.sourceImageStorageId) {
    return <AuthedImage fileId={recipe.sourceImageStorageId} style={styles.photo} />;
  }
  if (recipe?.sourceImageUrl && !failed) {
    return (
      <Image
        source={{ uri: recipe.sourceImageUrl }}
        style={styles.photo}
        resizeMode="cover"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <View style={[styles.photo, styles.noPhoto]}>
      <LineIcon name="meals" size={72} weight={1.6} />
    </View>
  );
}

export default function RecipeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useRecipe(id);
  const addToShopping = useAddRecipeToShopping();
  const detail = query.data;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      <View>
        <Photo recipe={detail?.recipe} />
        <View style={styles.photoActions}>
          <RoundButton icon="back" label={t('action.back')} onPress={() => router.back()} />
          {detail ? (
            <RoundButton
              icon="open"
              label={t('recipe.openSource')}
              onPress={() => void Linking.openURL(detail.recipe.sourceUrl)}
            />
          ) : null}
        </View>
      </View>

      {!detail ? (
        <StateView
          kind={query.isPending ? 'loading' : 'error'}
          message={query.isError ? t('recipe.loadFailed') : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.content}>
            <Text accessibilityRole="header" style={type.largeTitle}>
              {detail.recipe.title}
            </Text>
            <Text style={styles.source}>
              {detail.recipe.sourceName ?? detail.recipe.sourceDomain}
            </Text>
            {detail.recipe.notes ? <Text style={styles.text}>{detail.recipe.notes}</Text> : null}

            {detail.sections.map((section, index) => (
              <View key={`${section.name}-${index}`} style={styles.section}>
                {section.name ? <Text style={type.title}>{section.name}</Text> : null}
                {section.ingredients.length > 0 ? (
                  <View>
                    <Text style={type.section}>{t('recipe.ingredients')}</Text>
                    {section.ingredients.map((ingredient) => (
                      <View key={ingredient.id} style={styles.ingredient}>
                        <Text style={styles.text}>{ingredient.text}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {section.steps.length > 0 ? (
                  <View style={styles.steps}>
                    <Text style={type.section}>{t('recipe.steps')}</Text>
                    {section.steps.map((step, stepIndex) => (
                      <View key={step.id} style={styles.step}>
                        <Text style={styles.stepNumber}>{stepIndex + 1}</Text>
                        <Text style={[styles.text, ui.rowText]}>{step.text}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            ))}
          </ScrollView>

          <View style={styles.footer}>
            {addToShopping.isError ? (
              <Text accessibilityRole="alert" style={styles.failed}>
                {t('recipe.addToCartFailed')}
              </Text>
            ) : null}
            <PillButton
              tone="outline"
              label={
                addToShopping.isSuccess
                  ? t('recipe.added', { count: addToShopping.data.length })
                  : t('recipe.addToCart')
              }
              disabled={addToShopping.isSuccess || detail.ingredients.length === 0}
              busy={addToShopping.isPending}
              onPress={() => addToShopping.mutate(detail)}
            />
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', height: 236, borderRadius: 0, borderWidth: 0 },
  noPhoto: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.tapeYellow,
  },
  photoActions: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.page,
    right: spacing.page,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  content: { padding: spacing.page, paddingBottom: spacing.xl },
  source: { ...type.body, color: colors.textSecondary, marginTop: 4, marginBottom: spacing.sm },
  section: { gap: spacing.md, marginTop: spacing.md },
  ingredient: {
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  text: { ...type.body, fontSize: 17, lineHeight: 24 },
  steps: { gap: 10 },
  step: { flexDirection: 'row', gap: 10 },
  stepNumber: { minWidth: 22, fontFamily: fonts.display, fontSize: 17, lineHeight: 24, color: colors.ink },
  footer: { gap: spacing.sm, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
  failed: { ...type.body, color: colors.errorText },
});
