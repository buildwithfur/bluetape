import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { RecipeDetail } from '@bluetape/core/contracts';
import { useAiPermission } from '../../../src/aiPermission';
import {
  useDeleteRecipe,
  useFamily,
  useRecipe,
  useTranslate,
  useTranslations,
} from '../../../src/api';
import { DetailBar } from '../../../src/components/DetailBar';
import { Ask, FormError, PillButton, SmallButton } from '../../../src/components/form';
import { LanguageButton, LanguageMenu } from '../../../src/components/LanguageMenu';
import { LineIcon } from '../../../src/components/LineIcon';
import { RecipePhoto } from '../../../src/components/RecipePhoto';
import { ShoppingToggle } from '../../../src/components/ShoppingToggle';
import { RoundButton, StateView, ui } from '../../../src/components/ui';
import {
  languageChoices,
  originalText,
  recipeFields,
  recipeText,
  sameLanguage,
  savedLanguage,
} from '../../../src/recipeLanguage';
import { useRecipeShopping } from '../../../src/recipeShopping';
import { colors, fonts, hairline, spacing, type } from '../../../src/theme';

/** The recipe in the language being read, and what the language menu needs. */
function useRecipeReading(detail: RecipeDetail) {
  const { i18n } = useTranslation();
  const family = useFamily(detail.recipe.familyId);
  const translate = useTranslate();
  const { withAi } = useAiPermission();
  const [picked, setPicked] = useState<string | null>(null);
  const fields = recipeFields(detail);
  const saved = savedLanguage(detail) ?? i18n.language;
  const choices = languageChoices(detail, family.data?.ownerLocale, i18n.language);

  // Opens in the reader's language when that is already translated.
  const target = picked ?? i18n.language;
  const isStored = (locale: string) =>
    sameLanguage(locale, saved) || sameLanguage(locale, detail.original?.locale);
  const translations = useTranslations(fields, isStored(target) ? null : target);
  const isTranslated = translations.data?.missing.length === 0;
  const nothingCame = translate.isError && !translations.data?.texts.size;
  const locale = picked && !nothingCame ? picked : isTranslated ? target : saved;

  const original = sameLanguage(locale, detail.original?.locale) ? originalText(detail) : null;
  const translated = sameLanguage(locale, saved) ? undefined : translations.data?.texts;

  return {
    locale,
    choices,
    text: original ?? recipeText(detail, translated ?? new Map()),
    busy: translate.isPending,
    failed: translate.isError,
    pick: (next: string) => {
      const show = () => {
        setPicked(next);
        translate.reset();
        if (!isStored(next)) translate.mutate({ fields, locale: next });
      };
      if (isStored(next)) show();
      else withAi(show);
    },
  };
}

function Recipe({ detail }: { detail: RecipeDetail }) {
  const { t } = useTranslation();
  const router = useRouter();
  const remove = useDeleteRecipe();
  const shopping = useRecipeShopping(detail.ingredients.map((ingredient) => ingredient.text));
  const { locale, choices, text, busy, failed, pick } = useRecipeReading(detail);
  const [menuOpen, setMenuOpen] = useState(false);
  const [asking, setAsking] = useState(false);

  // The original can hold other lines than the saved recipe, once that was edited.
  const shown = text.parts.flatMap((part) => part.ingredients);
  const matches = shown.length === detail.ingredients.length;
  const firstLine = (part: number) =>
    text.parts.slice(0, part).reduce((count, { ingredients }) => count + ingredients.length, 0);

  return (
    <>
      <View>
        <RecipePhoto
          fileId={detail.recipe.sourceImageStorageId}
          url={detail.recipe.sourceImageUrl}
          style={styles.photo}
          fallback={
            <View style={[styles.photo, styles.noPhoto]}>
              <LineIcon name="meals" size={72} weight={1.6} />
            </View>
          }
        />
        <View style={styles.photoActions}>
          <RoundButton icon="back" label={t('action.back')} plain onPress={() => router.back()} />
          <View style={styles.photoRight}>
            <LanguageButton
              locale={locale}
              open={menuOpen}
              busy={busy}
              onPress={() => setMenuOpen(!menuOpen)}
            />
            {detail.canManage ? (
              <SmallButton
                tone="plain"
                label={t('action.edit')}
                onPress={() =>
                  router.push({ pathname: '/recipes/edit', params: { id: detail.recipe.id } })
                }
              />
            ) : null}
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.head}>
          <Text accessibilityRole="header" style={type.largeTitle}>
            {text.title}
          </Text>
          <Text style={styles.counts}>
            {[
              t('recipe.ingredientCount', { count: detail.recipe.ingredientCount }),
              t('recipe.stepCount', { count: detail.recipe.stepCount }),
            ].join(', ')}
          </Text>
          <FormError message={failed ? t('recipe.language.failed') : null} />
        </View>

        {text.parts.map((part, index) => (
          <View key={index} style={styles.section}>
            {part.name ? <Text style={styles.partName}>{part.name}</Text> : null}
            {part.ingredients.length > 0 ? (
              <View>
                <Text style={type.section}>{t('recipe.ingredients')}</Text>
                {part.ingredients.map((ingredient, row) => (
                  <View key={row} style={styles.ingredient}>
                    <Text style={[styles.text, ui.rowText]}>{ingredient}</Text>
                    {matches ? (
                      <ShoppingToggle
                        name={ingredient}
                        state={shopping.stateOf(firstLine(index) + row)}
                        onPress={() => shopping.toggle(firstLine(index) + row)}
                      />
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}
            {part.steps.length > 0 ? (
              <View style={styles.steps}>
                <Text style={type.section}>{t('recipe.steps')}</Text>
                {part.steps.map((step, row) => (
                  <View key={row} style={styles.step}>
                    <Text style={styles.stepNumber}>{row + 1}</Text>
                    <Text style={[styles.text, ui.rowText]}>{step}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ))}

        {text.notes ? (
          <View>
            <Text style={type.section}>{t('recipe.notes')}</Text>
            <Text style={styles.text}>{text.notes}</Text>
          </View>
        ) : null}

        <View style={styles.rows}>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t('recipe.openSource')}
            onPress={() => void Linking.openURL(detail.recipe.sourceUrl)}
            style={[styles.row, detail.canManage && styles.rowLine]}
          >
            <Text numberOfLines={1} style={[styles.rowText, ui.rowText]}>
              {detail.recipe.sourceName ?? detail.recipe.sourceDomain}
            </Text>
            <LineIcon name="open" />
          </Pressable>
          {detail.canManage ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setAsking(true)}
              style={styles.row}
            >
              <Text style={[styles.rowText, { color: colors.errorText }]}>
                {t('action.delete')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      {asking ? (
        <View style={[styles.footer, styles.asking]}>
          <FormError message={remove.isError ? t('common.deleteFailed') : null} />
          <Ask
            question={t('task.deleteConfirm', { title: text.title })}
            confirm={t('action.delete')}
            busy={remove.isPending}
            onKeep={() => setAsking(false)}
            onConfirm={() =>
              remove.mutate(detail.recipe.id, { onSuccess: () => router.back() })
            }
          />
        </View>
      ) : detail.ingredients.length > 0 ? (
        <View style={styles.footer}>
          <FormError message={shopping.failed ? t('shopping.updateFailed') : null} />
          <PillButton
            tone="outline"
            label={t(shopping.allOn ? 'recipe.seeShopping' : 'recipe.addAll')}
            busy={shopping.addingAll}
            onPress={shopping.allOn ? () => router.dismissTo('/shopping') : shopping.addAll}
          />
        </View>
      ) : null}

      {menuOpen ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('action.close')}
            onPress={() => setMenuOpen(false)}
            style={StyleSheet.absoluteFill}
          />
          <SafeAreaView edges={['top']} pointerEvents="box-none" style={styles.menu}>
            <LanguageMenu
              choices={choices}
              locale={locale}
              onPick={(next) => {
                setMenuOpen(false);
                pick(next);
              }}
            />
          </SafeAreaView>
        </>
      ) : null}
    </>
  );
}

export default function RecipeScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useRecipe(id);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={ui.screen}>
      {query.data ? (
        <Recipe detail={query.data} />
      ) : (
        <>
          <DetailBar title={t('recipe.detail')} />
          <StateView
            kind={query.isPending ? 'loading' : 'error'}
            message={query.isError ? t('recipe.loadFailed') : undefined}
            onRetry={() => void query.refetch()}
          />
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
  photoRight: { flexDirection: 'row', gap: spacing.sm },
  content: { gap: spacing.page, padding: spacing.page, paddingBottom: spacing.lg },
  head: { gap: spacing.xs },
  counts: { ...type.body, color: colors.textSecondary },
  partName: { ...type.title, fontSize: 26, lineHeight: 31 },
  section: { gap: 14 },
  ingredient: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: spacing.xs,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  text: { ...type.body, fontSize: 17, lineHeight: 24 },
  steps: { gap: 10 },
  step: { flexDirection: 'row', gap: 10 },
  stepNumber: { minWidth: 22, fontFamily: fonts.display, fontSize: 17, lineHeight: 24, color: colors.ink },
  footer: { gap: spacing.sm, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
  asking: { paddingTop: 14, borderTopWidth: hairline, borderTopColor: colors.border },
  rows: { borderTopWidth: hairline, borderTopColor: colors.border },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowLine: { borderBottomWidth: hairline, borderBottomColor: colors.border },
  rowText: { fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 23, color: colors.ink },
  menu: { position: 'absolute', top: 68, right: spacing.page },
});
