import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../../src/components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { FamilyRoleWithOwner, Recipe } from '@bluetape/core/contracts';
import { MEALS, type PlannedDish } from '@bluetape/core/contracts/meals';
import {
  useMembers,
  usePlannedDishes,
  useRecipes,
  useRemoveDish,
  useResetPlan,
  useSync,
} from '../../../src/api';
import { useBarRoom } from '../../../src/bar';
import { WeekStrip } from '../../../src/components/Calendar';
import { Segments } from '../../../src/components/Choices';
import { Empty } from '../../../src/components/Empty';
import { FormError, PillButton, SmallButton } from '../../../src/components/form';
import { LineIcon } from '../../../src/components/LineIcon';
import { useBringIntoView, type Lit } from '../../../src/components/Lit';
import { toPeople, type Person } from '../../../src/components/people';
import { RecipeGrid, TonightCard } from '../../../src/components/RecipeGrid';
import { RecipeImports } from '../../../src/components/RecipeImports';
import { DishPhoto } from '../../../src/components/RecipeList';
import { RecipePhoto } from '../../../src/components/RecipePhoto';
import { PageHeader, RoundButton, StateView, ui } from '../../../src/components/ui';
import { addDays, shortDate, shortWeekday, todayInSingapore, weekdayName, weekOf } from '../../../src/dates';
import { dishesAt, ingredientList, type Slot } from '../../../src/meals';
import { useRecipeLanding } from '../../../src/recipeLanding';
import { useRecipeShopping } from '../../../src/recipeShopping';
import { colors, fonts, hairline, radius, spacing, type } from '../../../src/theme';
import { closesKeyboard } from '../../../src/keyboard';

const VIEWS = ['day', 'week', 'recipes'] as const;
type View_ = (typeof VIEWS)[number];

interface Me {
  userId: string;
  role: FamilyRoleWithOwner;
}

function WeekBar({ week, onMove }: { week: string[]; onMove: (days: number) => void }) {
  const { t, i18n } = useTranslation();
  const arrow = (label: string, icon: 'back' | 'next', days: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onMove(days)}
      style={styles.icon}
    >
      <LineIcon name={icon} />
    </Pressable>
  );
  return (
    <View style={styles.weekBar}>
      {arrow(t('meals.previousWeek'), 'back', -7)}
      <Text accessibilityLiveRegion="polite" style={styles.weekLabel}>
        {shortDate(week[0]!, i18n.language)} – {shortDate(week[6]!, i18n.language)}
      </Text>
      {arrow(t('meals.nextWeek'), 'next', 7)}
    </View>
  );
}

function DayView({
  date,
  dishes,
  me,
  hasRecipes,
}: {
  date: string;
  dishes: PlannedDish[];
  me: Me;
  hasRecipes: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const remove = useRemoveDish();
  const add = (slot: Slot) => router.push({ pathname: '/meals/dish', params: { ...slot } });

  const row = (dish: PlannedDish) => {
    const link = dish.recipe
      ? {
          label: t('meals.savedRecipe'),
          color: colors.textSecondary,
          open: () => router.push(`/recipes/${dish.recipe!.id}`),
        }
      : hasRecipes
        ? {
            label: t('meals.findRecipe'),
            color: colors.accent,
            open: () =>
              router.push({ pathname: '/meals/dish', params: { id: dish.id, name: dish.name } }),
          }
        : null;
    return (
      <View key={dish.id} style={styles.dish}>
        <Pressable
          accessibilityRole={link ? 'button' : 'text'}
          disabled={!link}
          onPress={link?.open}
          style={styles.dishMain}
        >
          <DishPhoto fileId={dish.recipe?.imageFileId} url={dish.recipe?.imageUrl} size={52} />
          <View style={styles.dishText}>
            <Text style={styles.dishName}>{dish.name}</Text>
            {link ? <Text style={[type.meta, { color: link.color }]}>{link.label}</Text> : null}
          </View>
        </Pressable>
        {me.role !== 'user' || dish.createdBy === me.userId ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('meals.removeDish', { name: dish.name })}
            onPress={() => remove.mutate(dish)}
            style={styles.icon}
          >
            <LineIcon name="close" size={20} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <>
      <FormError message={remove.isError ? t('meals.removeFailed') : null} />
      {MEALS.map((meal) => (
        <View key={meal}>
          <View style={styles.meal}>
            <Text accessibilityRole="header" style={type.section}>
              {t(`meals.${meal}`)}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('meals.addTo', { meal: t(`meals.${meal}`) })}
              onPress={() => add({ date, meal })}
              style={styles.icon}
            >
              <LineIcon name="add" size={24} color={colors.accent} />
            </Pressable>
          </View>
          {dishesAt(dishes, { date, meal }).map(row)}
        </View>
      ))}
    </>
  );
}

function IngredientsCard({ lines }: { lines: string[] }) {
  const { t } = useTranslation();
  const router = useRouter();
  const shopping = useRecipeShopping(lines);
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={type.section}>
        {t('recipe.ingredients')}
      </Text>
      <Text style={type.body}>{lines.join(', ')}</Text>
      <PillButton
        label={t(shopping.allOn ? 'recipe.seeShopping' : 'recipe.addToCart')}
        busy={shopping.addingAll}
        onPress={shopping.allOn ? () => router.navigate('/shopping') : shopping.addAll}
      />
      <FormError
        message={shopping.failed && !shopping.allOn ? t('recipe.addToCartFailed') : null}
      />
    </View>
  );
}

function WeekView({
  week,
  dishes,
  today,
  onOpenDay,
}: {
  week: string[];
  dishes: PlannedDish[];
  today: string;
  onOpenDay: (date: string) => void;
}) {
  const { t, i18n } = useTranslation();
  // Food for days already gone needs no shopping.
  const lines = ingredientList(dishes.filter((dish) => dish.date >= today));

  return (
    <>
      <View style={styles.gridRow}>
        <View style={styles.gridDay} />
        {MEALS.map((meal) => (
          <Text key={meal} numberOfLines={1} adjustsFontSizeToFit style={styles.gridHead}>
            {t(`meals.${meal}`)}
          </Text>
        ))}
      </View>
      {week.map((date) => (
        <View key={date} style={styles.gridRow}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.gridDay, date === today && { color: colors.accent }]}
          >
            {shortWeekday(date, i18n.language)}
          </Text>
          {MEALS.map((meal) => {
            const planned = dishesAt(dishes, { date, meal });
            const pictured = planned.find(
              ({ recipe }) => recipe?.imageFileId || recipe?.imageUrl,
            )?.recipe;
            const names = planned.map((dish) => dish.name).join(', ');
            return (
              <Pressable
                key={meal}
                accessibilityRole="button"
                accessibilityLabel={`${weekdayName(date, i18n.language)}, ${t(`meals.${meal}`)}: ${names || t('meals.empty')}`}
                onPress={() => onOpenDay(date)}
                style={styles.cell}
              >
                <RecipePhoto
                  fileId={pictured?.imageFileId}
                  url={pictured?.imageUrl}
                  style={styles.tilePhoto}
                  fallback={
                    <View style={[styles.tile, planned.length === 0 && styles.tileEmpty]}>
                      <Text numberOfLines={3} style={styles.tileText}>
                        {planned[0]?.name}
                      </Text>
                    </View>
                  }
                />
              </Pressable>
            );
          })}
        </View>
      ))}
      {dishes.length === 0 ? <Text style={styles.nothing}>{t('meals.none')}</Text> : null}
      {lines.length > 0 ? <IngredientsCard key={week[0]} lines={lines} /> : null}
    </>
  );
}

function RecipesView({
  recipes,
  people,
  bringIntoView,
}: {
  recipes: Recipe[];
  people: Person[];
  bringIntoView: Lit['onShow'];
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const today = todayInSingapore();
  const planned = usePlannedDishes({ from: today, to: today });
  const { lit, dim } = useRecipeLanding();
  const open = (recipeId: string) => router.push(`/recipes/${recipeId}`);

  const dinner = dishesAt(planned.data ?? [], { date: today, meal: 'dinner' });
  const tonight = recipes.find(({ id }) => dinner.some((dish) => dish.recipe?.id === id));

  return (
    <View style={styles.recipes}>
      <RecipeImports
        people={people}
        onShow={bringIntoView}
        onReview={(jobId) => router.push(`/recipes/import/${jobId}`)}
        onSaved={open}
      />
      {tonight ? <TonightCard recipe={tonight} onOpen={() => open(tonight.id)} /> : null}
      <RecipeGrid
        recipes={recipes.filter((recipe) => recipe !== tonight)}
        litFor={({ id }) =>
          id === lit
            ? { color: colors.accentGlow, onShow: bringIntoView, onEnd: dim }
            : undefined
        }
        onOpen={({ id }) => open(id)}
      />
      {recipes.length === 0 ? <StateView kind="empty" message={t('recipe.none')} /> : null}
    </View>
  );
}

export default function MealsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const today = todayInSingapore();
  const room = useBarRoom();
  const [view, setView] = useState<View_>('day');
  const [date, setDate] = useState(today);
  const [refreshing, setRefreshing] = useState(false);

  const week = weekOf(date);
  const range = { from: week[0]!, to: week[6]! };
  const sync = useSync();
  const dishes = usePlannedDishes(range);
  const recipes = useRecipes();
  const reset = useResetPlan();
  const members = useMembers(sync.data?.family.id);
  const people = toPeople(members.data ?? []);
  const { list, content: page, bringIntoView } = useBringIntoView(room);

  const me = sync.data ? { userId: sync.data.profile.userId, role: sync.data.role } : null;
  const canPlan = me !== null && me.role !== 'user';
  const canPlanWithAi =
    canPlan && sync.data?.features?.includes('mealPlans') && range.to >= today;
  const shown = view === 'recipes' ? recipes : dishes;

  const refresh = async () => {
    setRefreshing(true);
    await shown.refetch();
    setRefreshing(false);
  };

  const confirmReset = () =>
    Alert.alert(
      t('meals.resetConfirm', { count: dishes.data?.length ?? 0 }),
      `${shortDate(range.from, i18n.language)} – ${shortDate(range.to, i18n.language)}`,
      [
        { text: t('action.cancel'), style: 'cancel' },
        { text: t('meals.reset'), style: 'destructive', onPress: () => reset.mutate(range) },
      ],
    );

  const content = () => {
    if (view === 'recipes') {
      return recipes.data ? (
        <RecipesView recipes={recipes.data} people={people} bringIntoView={bringIntoView} />
      ) : null;
    }
    if (!dishes.data || !me) return null;
    if (view === 'day' && dishes.data.length === 0) {
      return (
        <Empty drawing="meals" title={t('meals.none')}>
          <SmallButton
            tone="accent"
            label={t('meals.add')}
            onPress={() =>
              router.push({ pathname: '/meals/dish', params: { date, meal: 'dinner' } })
            }
          />
        </Empty>
      );
    }
    return view === 'day' ? (
      <DayView
        date={date}
        dishes={dishes.data}
        me={me}
        hasRecipes={Boolean(recipes.data?.length)}
      />
    ) : (
      <WeekView
        week={week}
        dishes={dishes.data}
        today={today}
        onOpenDay={(day) => {
          setDate(day);
          setView('day');
        }}
      />
    );
  };

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <PageHeader
        title={t('nav.meals')}
        right={
          <View style={styles.actions}>
            {view === 'recipes' ? (
              <RoundButton
                icon="search"
                label={t('search.title')}
                onPress={() => router.push('/search')}
              />
            ) : null}
            {view === 'week' && canPlan && dishes.data?.length ? (
              <RoundButton icon="trash" label={t('meals.reset')} onPress={confirmReset} />
            ) : null}
            {view !== 'recipes' && canPlanWithAi ? (
              <SmallButton
                tone="accent"
                label={t('meals.planWithAi')}
                onPress={() =>
                  router.push({ pathname: '/meals/plan', params: { date, span: view } })
                }
              />
            ) : null}
          </View>
        }
      />
      <Segments
        options={VIEWS.map((value) => ({ value, label: t(`meals.view.${value}`) }))}
        value={view}
        onChange={setView}
      />
      {view === 'recipes' ? null : (
        <WeekBar week={week} onMove={(days) => setDate(addDays(date, days))} />
      )}
      {view === 'day' ? <WeekStrip selected={date} today={today} onPick={setDate} /> : null}
      <ScrollView
        {...list}
        style={styles.fill}
        {...closesKeyboard}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.textTertiary}
          />
        }
      >
        <View ref={page} collapsable={false} style={[styles.content, { paddingBottom: room }]}>
          <FormError message={reset.isError ? t('meals.resetFailed') : null} />
          {content() ?? (
            <StateView
              kind={shown.isError || sync.isError ? 'error' : 'loading'}
              onRetry={() => {
                void shown.refetch();
                void sync.refetch();
              }}
            />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  weekBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
  },
  weekLabel: { fontFamily: fonts.sansSemiBold, fontSize: 16, lineHeight: 22, color: colors.ink },
  content: { paddingHorizontal: spacing.page },
  recipes: { gap: 18, paddingTop: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.sm },

  meal: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dish: { minHeight: 60, flexDirection: 'row', alignItems: 'center' },
  dishMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  dishText: { flex: 1, minWidth: 0 },
  dishName: { fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 22, color: colors.ink },

  gridRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  gridDay: { width: 42, fontFamily: fonts.display, fontSize: 17, lineHeight: 22, color: colors.ink },
  gridHead: { ...type.meta, flex: 1, fontSize: 13, textAlign: 'center' },
  cell: { flex: 1, height: 52, alignItems: 'center', justifyContent: 'center' },
  tile: {
    alignSelf: 'stretch',
    height: 48,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: hairline,
    borderColor: colors.backgroundAlt,
    backgroundColor: colors.backgroundAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tilePhoto: { width: 48, height: 48, borderRadius: 13 },
  tileEmpty: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.outline,
    backgroundColor: colors.background,
  },
  tileText: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.ink,
    textAlign: 'center',
  },
  nothing: { ...type.body, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.lg },
  card: {
    gap: 10,
    marginTop: spacing.page,
    paddingHorizontal: 18,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.tapeYellow,
  },
});
