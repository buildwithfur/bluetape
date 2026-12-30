import * as Crypto from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { Recipe } from '@bluetape/core/contracts';
import { calendarDateSchema } from '@bluetape/core/contracts/today';
import { MEAL_LIMITS, MEALS, mealSchema, type Meal } from '@bluetape/core/contracts/meals';
import { useLinkRecipe, useRecipes, useSaveDishes } from '../../../src/api';
import { Choices } from '../../../src/components/Choices';
import { Field, FormError, ModalHeader, PillButton } from '../../../src/components/form';
import { RecipeList } from '../../../src/components/RecipeList';
import { matchRecipes } from '../../../src/meals';
import { colors, spacing } from '../../../src/theme';
import { KeyboardScreen } from '../../../src/components/KeyboardScreen';
import { closesKeyboard } from '../../../src/keyboard';

/** Adds a dish to a meal, or finds the saved recipe for a dish already there. */
export default function DishScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{
    id?: string;
    name?: string;
    date?: string;
    meal?: string;
  }>();
  const recipes = useRecipes();
  const save = useSaveDishes();
  const link = useLinkRecipe();
  const dishId = params.id;
  // A family's own name for a dish seldom matches a recipe title, so start from
  // the closest titles and let the text be changed.
  const [text, setText] = useState(params.name ?? '');
  const [error, setError] = useState<string | null>(null);
  // The same dish keeps its ID, so trying again after a lost reply adds nothing.
  const attempt = useRef({ what: '', id: '' });
  const busy = save.isPending || link.isPending;

  const date = calendarDateSchema.safeParse(params.date).data;
  const asked = mealSchema.safeParse(params.meal).data;
  const [meal, setMeal] = useState<Meal>(asked ?? 'dinner');

  const choose = async (recipe: Recipe | null) => {
    if (busy) return;
    const name = recipe?.title.slice(0, MEAL_LIMITS.name) ?? text.trim();
    if (!name) {
      setError(t('meals.nameRequired'));
      return;
    }
    setError(null);
    try {
      if (dishId && recipe) await link.mutateAsync({ dishId, recipeId: recipe.id });
      else if (date) {
        const what = `${meal} ${recipe?.id ?? name}`;
        if (attempt.current.what !== what) attempt.current = { what, id: Crypto.randomUUID() };
        await save.mutateAsync({
          dishes: [{ id: attempt.current.id, date, meal, name, recipeId: recipe?.id ?? null }],
        });
      }
      router.back();
    } catch {
      setError(t('common.saveFailed'));
    }
  };

  const matches = matchRecipes(recipes.data ?? [], text);

  return (
    <KeyboardScreen>
      <ModalHeader
        title={
          dishId
            ? t('meals.findRecipe')
            : asked
              ? t('meals.addTo', { meal: t(`meals.${asked}`) })
              : t('meals.add')
        }
        onClose={() => router.back()}
      />
      <View style={styles.field}>
        {dishId || asked ? null : (
          <Choices
            options={MEALS.map((value) => ({ value, label: t(`meals.${value}`) }))}
            value={meal}
            onChange={setMeal}
          />
        )}
        <Field
          label={t('meals.dish')}
          value={text}
          onChangeText={(value) => {
            setText(value);
            setError(null);
          }}
          autoFocus={!dishId}
          maxLength={MEAL_LIMITS.name}
          returnKeyType="done"
          onSubmitEditing={dishId ? undefined : () => void choose(null)}
        />
        <FormError message={error} />
      </View>
      <ScrollView style={styles.fill} contentContainerStyle={styles.list} {...closesKeyboard}>
        <RecipeList
          // No title close to this dish: show every recipe instead of none.
          recipes={dishId && matches.length === 0 ? (recipes.data ?? []) : matches}
          onSelect={(recipe) => void choose(recipe)}
        />
      </ScrollView>
      {dishId ? null : (
        <View style={styles.footer}>
          <PillButton
            tone="accent"
            label={t('action.add')}
            busy={busy}
            onPress={() => void choose(null)}
          />
        </View>
      )}
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  field: { gap: spacing.sm, paddingHorizontal: spacing.page, paddingVertical: spacing.md },
  list: { paddingHorizontal: spacing.page },
  footer: { paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
