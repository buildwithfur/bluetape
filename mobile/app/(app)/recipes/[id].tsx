import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { RecipeDetail } from '@bluetape/core/contracts';
import { useAiPermission } from '../../../src/aiPermission';
import {
  useAddRecipeToShopping,
  useFamily,
  useRecipe,
  useTranslate,
  useTranslations,
} from '../../../src/api';
import { DetailBar } from '../../../src/components/DetailBar';
import { FormError, PillButton } from '../../../src/components/form';
import { LanguageButton, LanguageMenu } from '../../../src/components/LanguageMenu';
import { LineIcon } from '../../../src/components/LineIcon';
import { RecipePhoto } from '../../../src/components/RecipePhoto';
import { RoundButton, StateView, ui } from '../../../src/components/ui';
import {
  languageChoices,
  originalText,
  recipeFields,
  recipeText,
  sameLanguage,
  savedLanguage,
} from '../../../src/recipeLanguage';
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
  const addToShopping = useAddRecipeToShopping();
  const { locale, choices, text, busy, failed, pick } = useRecipeReading(detail);
  const [menuOpen, setMenuOpen] = useState(false);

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
          <LanguageButton
            locale={locale}
            open={menuOpen}
            busy={busy}
            onPress={() => setMenuOpen(!menuOpen)}
          />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={type.largeTitle}>
          {text.title}
        </Text>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('recipe.openSource')}
          onPress={() => void Linking.openURL(detail.recipe.sourceUrl)}
          style={styles.source}
        >
          <Text style={styles.sourceText}>
            {detail.recipe.sourceName ?? detail.recipe.sourceDomain}
          </Text>
          <LineIcon name="open" size={18} color={colors.accent} />
        </Pressable>
        <FormError message={failed ? t('recipe.language.failed') : null} />
        {text.notes ? <Text style={styles.text}>{text.notes}</Text> : null}

        {text.parts.map((part, index) => (
          <View key={index} style={styles.section}>
            {part.name ? <Text style={type.title}>{part.name}</Text> : null}
            {part.ingredients.length > 0 ? (
              <View>
                <Text style={type.section}>{t('recipe.ingredients')}</Text>
                {part.ingredients.map((ingredient, row) => (
                  <View key={row} style={styles.ingredient}>
                    <Text style={styles.text}>{ingredient}</Text>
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
      </ScrollView>

      <View style={styles.footer}>
        <FormError message={addToShopping.isError ? t('recipe.addToCartFailed') : null} />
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
  content: { padding: spacing.page, paddingBottom: spacing.xl },
  source: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  sourceText: { ...type.body, color: colors.accentText },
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
  menu: { position: 'absolute', top: 68, right: spacing.page },
});
