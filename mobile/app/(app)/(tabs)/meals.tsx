import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { FamilyRoleWithOwner } from '@bluetape/core/contracts';
import { MEALS, type PlannedDish } from '@bluetape/core/contracts/meals';
import {
  useAddLinesToShopping,
  usePlannedDishes,
  useRecipes,
  useRemoveDish,
  useResetPlan,
  useSync,
} from '../../../src/api';
import { FormError, PillButton } from '../../../src/components/form';
import { DishPhoto, RecipeList } from '../../../src/components/RecipeList';
import { StateView, ui } from '../../../src/components/ui';
import { addDays, shortDate, todayInSingapore, weekdayName, weekOf } from '../../../src/dates';
import { dishesAt, ingredientList, type Slot } from '../../../src/meals';
import { colors, fonts, hairline, radius, spacing, type } from '../../../src/theme';

const VIEWS = ['day', 'week', 'recipes'] as const;
type View_ = (typeof VIEWS)[number];

interface Me {
  userId: string;
  role: FamilyRoleWithOwner;
}

function Views({ value, onChange }: { value: View_; onChange: (view: View_) => void }) {
  const { t } = useTranslation();
  return (
    <View accessibilityRole="tablist" style={styles.views}>
      {VIEWS.map((view) => {
        const selected = view === value;
        return (
          <Pressable
            key={view}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(view)}
            style={[styles.view, selected && { backgroundColor: colors.ink }]}
          >
            <Text style={[styles.viewText, selected && { color: colors.textOnAccent }]}>
              {t(`meals.view.${view}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function WeekBar({ week, onMove }: { week: string[]; onMove: (days: number) => void }) {
  const { t, i18n } = useTranslation();
  const arrow = (label: string, icon: 'chevron-back' | 'chevron-forward', days: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onMove(days)}
      style={styles.icon}
    >
      <Ionicons name={icon} size={22} color={colors.ink} />
    </Pressable>
  );
  return (
    <View style={styles.weekBar}>
      {arrow(t('meals.previousWeek'), 'chevron-back', -7)}
      <Text accessibilityLiveRegion="polite" style={styles.weekLabel}>
        {shortDate(week[0]!, i18n.language)} – {shortDate(week[6]!, i18n.language)}
      </Text>
      {arrow(t('meals.nextWeek'), 'chevron-forward', 7)}
    </View>
  );
}

function DayView({
  week,
  date,
  dishes,
  me,
  hasRecipes,
  onPickDate,
}: {
  week: string[];
  date: string;
  dishes: PlannedDish[];
  me: Me;
  hasRecipes: boolean;
  onPickDate: (date: string) => void;
}) {
  const { t, i18n } = useTranslation();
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
          <DishPhoto fileId={dish.recipe?.imageFileId} size={52} />
          <View style={styles.dishText}>
            <Text style={styles.dishName}>{dish.name}</Text>
            {link ? <Text style={[type.meta, { color: link.color }]}>{link.label}</Text> : null}
          </View>
        </Pressable>
        {me.role !== 'user' || dish.createdBy === me.userId ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('meals.removeDish', { name: dish.name })}
            disabled={remove.isPending}
            onPress={() => remove.mutate(dish.id)}
            style={styles.icon}
          >
            <Ionicons name="close" size={22} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <>
      <View style={styles.days}>
        {week.map((day) => {
          const selected = day === date;
          const color = selected ? colors.ink : colors.textSecondary;
          return (
            <Pressable
              key={day}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${weekdayName(day, i18n.language)} ${shortDate(day, i18n.language)}`}
              onPress={() => onPickDate(day)}
              style={[styles.day, selected && { backgroundColor: colors.tapeYellow }]}
            >
              <Text numberOfLines={1} style={[styles.dayName, { color }]}>
                {weekdayName(day, i18n.language, 'short')}
              </Text>
              <Text style={[styles.dayNumber, { color }]}>{Number(day.slice(8))}</Text>
            </Pressable>
          );
        })}
      </View>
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
              <Ionicons name="add" size={26} color={colors.accent} />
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
  const add = useAddLinesToShopping();
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={type.section}>
        {t('meals.ingredients')}
      </Text>
      <Text style={type.body}>{lines.join(', ')}</Text>
      <PillButton
        label={t('meals.addToShopping')}
        busy={add.isPending}
        onPress={() => add.mutate(lines)}
      />
      {add.data || add.isError ? (
        <Text accessibilityLiveRegion="polite" style={styles.cardNote}>
          {!add.data
            ? t('recipe.addToCartFailed')
            : add.data.length > 0
              ? t('meals.added', { count: add.data.length })
              : t('meals.alreadyListed')}
        </Text>
      ) : null}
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
            {weekdayName(date, i18n.language, 'short')}
          </Text>
          {MEALS.map((meal) => {
            const planned = dishesAt(dishes, { date, meal });
            const photo = planned.find((dish) => dish.recipe?.imageFileId)?.recipe?.imageFileId;
            const names = planned.map((dish) => dish.name).join(', ');
            return (
              <Pressable
                key={meal}
                accessibilityRole="button"
                accessibilityLabel={`${weekdayName(date, i18n.language)}, ${t(`meals.${meal}`)}: ${names || t('meals.empty')}`}
                onPress={() => onOpenDay(date)}
                style={styles.cell}
              >
                {photo ? (
                  <DishPhoto fileId={photo} size={48} />
                ) : (
                  <View style={[styles.tile, planned.length === 0 && styles.tileEmpty]}>
                    <Text numberOfLines={3} style={styles.tileText}>
                      {planned[0]?.name}
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
      {dishes.length === 0 ? <Text style={styles.nothing}>{t('today.nothingPlanned')}</Text> : null}
      {lines.length > 0 ? <IngredientsCard key={week[0]} lines={lines} /> : null}
    </>
  );
}

export default function MealsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const today = todayInSingapore();
  const [view, setView] = useState<View_>('day');
  const [date, setDate] = useState(today);
  const [refreshing, setRefreshing] = useState(false);

  const week = weekOf(date);
  const range = { from: week[0]!, to: week[6]! };
  const sync = useSync();
  const dishes = usePlannedDishes(range);
  const recipes = useRecipes();
  const reset = useResetPlan();

  const me = sync.data ? { userId: sync.data.profile.userId, role: sync.data.role } : null;
  const canPlan = me !== null && me.role !== 'user';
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
      if (!recipes.data) return null;
      return recipes.data.length > 0 ? (
        <RecipeList
          recipes={recipes.data}
          onSelect={(recipe) => router.push(`/recipes/${recipe.id}`)}
        />
      ) : (
        <StateView kind="empty" message={t('recipe.none')} />
      );
    }
    if (!dishes.data || !me) return null;
    return view === 'day' ? (
      <DayView
        week={week}
        date={date}
        dishes={dishes.data}
        me={me}
        hasRecipes={Boolean(recipes.data?.length)}
        onPickDate={setDate}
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
      <View style={styles.header}>
        <Text accessibilityRole="header" style={type.largeTitle}>
          {t('nav.meals')}
        </Text>
        {view === 'week' && canPlan && dishes.data?.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('meals.reset')}
            disabled={reset.isPending}
            onPress={confirmReset}
            style={[styles.icon, styles.round]}
          >
            <Ionicons name="trash-outline" size={20} color={colors.ink} />
          </Pressable>
        ) : null}
      </View>
      <Views value={view} onChange={setView} />
      {view === 'recipes' ? null : (
        <WeekBar week={week} onMove={(days) => setDate(addDays(date, days))} />
      )}
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[styles.content, view === 'recipes' && { paddingTop: spacing.sm }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.textTertiary}
          />
        }
      >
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
      </ScrollView>
      {canPlan && view !== 'recipes' && range.to >= today ? (
        <View style={styles.footer}>
          <PillButton
            tone="accent"
            label={t('meals.planWithAi')}
            onPress={() =>
              router.push({ pathname: '/meals/plan', params: { date, span: view } })
            }
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.page,
    paddingTop: spacing.md,
    paddingBottom: 14,
  },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  round: { borderRadius: 22, backgroundColor: colors.backgroundAlt },
  views: {
    flexDirection: 'row',
    marginHorizontal: spacing.page,
    padding: 4,
    borderRadius: 24,
    backgroundColor: colors.backgroundAlt,
  },
  view: { flex: 1, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  viewText: { fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 22, color: colors.ink },
  weekBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
  },
  weekLabel: { fontFamily: fonts.sansSemiBold, fontSize: 16, lineHeight: 22, color: colors.ink },
  content: { paddingHorizontal: spacing.page, paddingBottom: spacing.lg },
  footer: { paddingHorizontal: spacing.page, paddingVertical: spacing.sm },

  days: { flexDirection: 'row', gap: 4, marginBottom: spacing.sm },
  day: { flex: 1, height: 60, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dayName: { fontFamily: fonts.sansMedium, fontSize: 13, lineHeight: 17 },
  dayNumber: { fontFamily: fonts.display, fontSize: 20, lineHeight: 24 },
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
  cardNote: { fontFamily: fonts.sansMedium, fontSize: 15, lineHeight: 20, color: colors.ink, textAlign: 'center' },
});
