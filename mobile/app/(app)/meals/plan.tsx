import * as Crypto from 'expo-crypto';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppError } from '@bluetape/core/api';
import {
  EFFORTS,
  MEALS,
  type Meal,
  type SuggestMealsInput,
} from '@bluetape/core/contracts/meals';
import { calendarDateSchema } from '@bluetape/core/contracts/today';
import { useAiPermission } from '../../../src/aiPermission';
import {
  suggestMeals,
  usePlannedDishes,
  useRecentlyBought,
  useSaveDishes,
} from '../../../src/api';
import { Chips, Choices, Group } from '../../../src/components/Choices';
import {
  FormError,
  LinkButton,
  ModalHeader,
  PillButton,
  TapeRoll,
} from '../../../src/components/form';
import { LineIcon } from '../../../src/components/LineIcon';
import { DishPhoto } from '../../../src/components/RecipeList';
import { allTags, TagField, type Tags } from '../../../src/components/TagField';
import { StateView } from '../../../src/components/ui';
import { shortDate, todayInSingapore, weekdayName, weekOf } from '../../../src/dates';
import {
  DEFAULT_CHOICES,
  dishesAt,
  dishesToSave,
  draftGaps,
  emptySlots,
  keptDishes,
  parseChoices,
  refill,
  refillRequest,
  startDraft,
  toggleRemoved,
  type Draft,
  type PlanChoices,
  type Slot,
} from '../../../src/meals';
import { colors, fonts, hairline, spacing, type } from '../../../src/theme';
import { closesKeyboard } from '../../../src/keyboard';

const CHOICES_KEY = 'bluetape.mealChoices';
const CUISINES = ['chinese', 'indonesian', 'malay', 'thai', 'indian', 'japanese', 'italian'] as const;
const DIETS = ['halal', 'vegetarian', 'noNuts', 'noSeafood', 'notSpicy', 'toddler'] as const;

const newId = () => Crypto.randomUUID();

type Phase =
  | { name: 'form' }
  | { name: 'waiting' }
  | { name: 'failed'; notSetUp: boolean }
  | { name: 'review'; draft: Draft };

type Preferences = Omit<SuggestMealsInput, 'meals' | 'kept' | 'rejected'>;

/** The roll of tape, rocking while the plan is made. Still for reduced motion. */
function Waiting() {
  const { t } = useTranslation();
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const rocking = Animated.loop(
      Animated.sequence(
        [1, -1, 0].map((toValue) =>
          Animated.timing(turn, { toValue, duration: 450, useNativeDriver: true }),
        ),
      ),
    );
    let gone = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (!reduced && !gone) rocking.start();
    });
    return () => {
      gone = true;
      rocking.stop();
    };
  }, [turn]);
  const rotate = turn.interpolate({ inputRange: [-1, 1], outputRange: ['-6deg', '6deg'] });
  return (
    <View style={styles.middle}>
      <Animated.View style={{ transform: [{ rotate }] }}>
        <TapeRoll height={220} />
      </Animated.View>
      <Text accessibilityLiveRegion="polite" style={styles.big}>
        {t('meals.planning')}
      </Text>
    </View>
  );
}

function Review({
  draft,
  busy,
  onToggle,
}: {
  draft: Draft;
  busy: boolean;
  onToggle: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const dates = [...new Set(draft.slots.map((slot) => slot.date))];

  const mealRows = (slot: Slot) => {
    const dishes = dishesAt(draft.dishes, slot);
    if (dishes.length === 0) {
      return (
        <View style={styles.row}>
          <View style={styles.gap} />
          <Text style={[styles.dish, styles.removed]}>{t('meals.empty')}</Text>
        </View>
      );
    }
    return dishes.map((dish) => (
      <View key={dish.id} style={styles.row}>
        {dish.removed ? (
          <View style={styles.gap} />
        ) : (
          <DishPhoto fileId={dish.recipe?.imageFileId} url={dish.recipe?.imageUrl} size={52} />
        )}
        <View style={styles.rowText}>
          <Text style={[styles.dish, dish.removed && [styles.removed, styles.struck]]}>
            {dish.name}
          </Text>
          {dish.recipe ? <Text style={type.meta}>{t('meals.savedRecipe')}</Text> : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(dish.removed ? 'meals.keepDish' : 'meals.removeDish', {
            name: dish.name,
          })}
          disabled={busy}
          onPress={() => onToggle(dish.id)}
          style={styles.action}
        >
          <Text style={styles.actionText}>{t(dish.removed ? 'action.undo' : 'action.remove')}</Text>
        </Pressable>
      </View>
    ));
  };

  return dates.map((date) => (
    <View key={date} style={styles.date}>
      <Text accessibilityRole="header" style={type.section}>
        {weekdayName(date, i18n.language)}
      </Text>
      {draft.slots
        .filter((slot) => slot.date === date)
        .map((slot) => (
          <View key={slot.meal}>
            <Text style={styles.mealName}>{t(`meals.${slot.meal}`)}</Text>
            {mealRows(slot)}
          </View>
        ))}
    </View>
  ));
}

export default function PlanMealsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { withAi } = useAiPermission();
  const params = useLocalSearchParams<{ date?: string; span?: string }>();
  const today = todayInSingapore();
  const asked = calendarDateSchema.safeParse(params.date).data ?? today;
  const week = weekOf(asked);
  const day = asked < today ? today : asked;

  const planned = usePlannedDishes({ from: week[0]!, to: week[6]! });
  const bought = useRecentlyBought();
  const save = useSaveDishes();

  const [phase, setPhase] = useState<Phase>({ name: 'form' });
  const [span, setSpan] = useState<'day' | 'week'>(params.span === 'day' ? 'day' : 'week');
  const [meals, setMeals] = useState<Meal[]>(DEFAULT_CHOICES.meals);
  const [effort, setEffort] = useState(DEFAULT_CHOICES.effort);
  const [cuisines, setCuisines] = useState<Tags>({ selected: [], text: '' });
  const [diet, setDiet] = useState<Tags>({ selected: [], text: '' });
  const [useUp, setUseUp] = useState<Tags>({ selected: [], text: '' });
  const [ready, setReady] = useState(false);
  const [refilling, setRefilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    void SecureStore.getItemAsync(CHOICES_KEY)
      .catch(() => null)
      .then((saved) => {
        const choices = parseChoices(saved);
        setMeals(choices.meals);
        setEffort(choices.effort);
        setCuisines({ selected: choices.cuisines, text: '' });
        setDiet({ selected: choices.diet, text: '' });
        setReady(true);
      });
    return () => request.current?.abort();
  }, []);

  const toForm = () => {
    request.current?.abort();
    setRefilling(false);
    setError(null);
    setPhase({ name: 'form' });
  };

  // Android's back button goes back one step, not out of the plan.
  const inForm = phase.name === 'form';
  useEffect(() => {
    if (inForm) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      toForm();
      return true;
    });
    return () => back.remove();
  }, [inForm]);

  const slots = planned.data
    ? emptySlots(planned.data, span === 'day' ? [day] : week, meals, today)
    : [];

  const preferences = (): Preferences => ({
    cuisines: allTags(cuisines),
    diet: allTags(diet),
    effort,
    useUp: allTags(useUp),
  });

  /** One request at a time. A cancelled one gives back nothing. */
  const ask = async (input: SuggestMealsInput) => {
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    try {
      const dishes = await suggestMeals(input, current.signal);
      return current.signal.aborted ? null : dishes;
    } catch (cause) {
      if (current.signal.aborted) return null;
      throw cause;
    }
  };

  const plan = async () => {
    const wanted = preferences();
    const choices: PlanChoices = {
      meals,
      effort,
      cuisines: wanted.cuisines ?? [],
      diet: wanted.diet ?? [],
    };
    void SecureStore.setItemAsync(CHOICES_KEY, JSON.stringify(choices)).catch(() => undefined);
    setPhase({ name: 'waiting' });
    try {
      const dishes = await ask({ ...wanted, meals: slots });
      if (dishes) setPhase({ name: 'review', draft: startDraft(slots, dishes, newId) });
    } catch (cause) {
      const notSetUp = cause instanceof AppError && cause.code === 'not_implemented';
      setPhase({ name: 'failed', notSetUp });
    }
  };

  const regenerate = async (draft: Draft) => {
    setError(null);
    setRefilling(true);
    try {
      const dishes = await ask({ ...preferences(), ...refillRequest(draft) });
      if (!dishes) return;
      setPhase({ name: 'review', draft: refill(draft, dishes, newId) });
    } catch {
      setError(t('meals.regenerateFailed'));
    }
    setRefilling(false);
  };

  const confirm = async (draft: Draft) => {
    setError(null);
    try {
      await save.mutateAsync(dishesToSave(draft));
      router.back();
    } catch {
      setError(t('meals.saveFailed'));
    }
  };

  const form = () => (
    <>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.form}
        {...closesKeyboard}
      >
        <Group label={t('meals.planFor')}>
          <Choices
            value={span}
            onChange={setSpan}
            options={[
              {
                value: 'day',
                label: day === today ? t('nav.today') : weekdayName(day, i18n.language),
              },
              {
                value: 'week',
                label: week.includes(today)
                  ? t('meals.thisWeek')
                  : `${shortDate(week[0]!, i18n.language)} – ${shortDate(week[6]!, i18n.language)}`,
              },
            ]}
          />
        </Group>
        <Group label={t('nav.meals')}>
          <Chips
            options={MEALS.map((meal) => ({ value: meal, label: t(`meals.${meal}`) }))}
            selected={meals}
            onToggle={(meal) =>
              setMeals(meals.includes(meal) ? meals.filter((item) => item !== meal) : [...meals, meal])
            }
          />
        </Group>
        <TagField
          label={t('meals.diet')}
          suggestions={DIETS.map((name) => t(`meals.diet.${name}`))}
          value={diet}
          onChange={setDiet}
        />
        <TagField
          label={t('meals.cuisines')}
          suggestions={CUISINES.map((name) => t(`meals.cuisine.${name}`))}
          value={cuisines}
          onChange={setCuisines}
        />
        <Group label={t('meals.effort')}>
          <Choices
            value={effort}
            onChange={setEffort}
            options={EFFORTS.map((value) => ({ value, label: t(`meals.effort.${value}`) }))}
          />
        </Group>
        <TagField
          label={t('meals.useUp')}
          suggestions={bought.data ?? []}
          value={useUp}
          onChange={setUseUp}
        />
      </ScrollView>
      <View style={styles.footer}>
        {meals.length > 0 && slots.length === 0 ? (
          <Text style={styles.note}>{t('meals.noneEmpty')}</Text>
        ) : null}
        <PillButton
          tone="accent"
          label={t('meals.makePlan')}
          disabled={slots.length === 0}
          onPress={() => withAi(() => void plan())}
        />
      </View>
    </>
  );

  const review = (draft: Draft) => {
    const gaps = draftGaps(draft).length;
    return (
      <>
        <ScrollView style={styles.fill} contentContainerStyle={styles.review}>
          <Review
            draft={draft}
            busy={refilling || save.isPending}
            onToggle={(id) => setPhase({ name: 'review', draft: toggleRemoved(draft, id) })}
          />
        </ScrollView>
        <View style={[styles.footer, styles.footerLine]}>
          <FormError message={error} />
          {gaps > 0 ? (
            <PillButton
              tone="outline"
              label={t('meals.regenerate', { count: gaps })}
              busy={refilling}
              disabled={save.isPending}
              onPress={() => void regenerate(draft)}
            />
          ) : null}
          <PillButton
            tone="accent"
            label={t('meals.confirm')}
            busy={save.isPending}
            disabled={refilling || keptDishes(draft).length === 0}
            onPress={() => void confirm(draft)}
          />
        </View>
      </>
    );
  };

  const body = () => {
    switch (phase.name) {
      case 'form':
        if (planned.isError) {
          return <StateView kind="error" onRetry={() => void planned.refetch()} />;
        }
        return ready && planned.data ? form() : <StateView kind="loading" />;
      case 'waiting':
        return (
          <>
            <Waiting />
            <View style={styles.footer}>
              <LinkButton label={t('action.cancel')} onPress={toForm} />
            </View>
          </>
        );
      case 'failed':
        return (
          <>
            <View accessibilityRole="alert" style={styles.middle}>
              <LineIcon name="alert" size={64} weight={1.6} />
              <Text style={styles.big}>
                {t(phase.notSetUp ? 'meals.aiOff' : 'meals.planFailed')}
              </Text>
            </View>
            <View style={styles.footer}>
              {phase.notSetUp ? null : (
                <PillButton tone="accent" label={t('action.retry')} onPress={() => withAi(() => void plan())} />
              )}
              <LinkButton
                label={t(phase.notSetUp ? 'action.back' : 'action.edit')}
                onPress={toForm}
              />
            </View>
          </>
        );
      case 'review':
        return review(phase.draft);
    }
  };

  return (
    <SafeAreaView style={styles.fill}>
      {/* A swipe down must not throw away a plan. */}
      <Stack.Screen options={{ gestureEnabled: inForm }} />
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ModalHeader
          title={t(phase.name === 'review' ? 'meals.review' : 'meals.planMeals')}
          icon={phase.name === 'review' ? 'back' : 'close'}
          onClose={phase.name === 'review' ? toForm : () => router.back()}
        />
        {body()}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  form: { gap: spacing.page, paddingHorizontal: spacing.page, paddingVertical: 14 },
  review: { gap: spacing.md, paddingHorizontal: spacing.page, paddingVertical: 14 },
  footer: { gap: spacing.sm, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
  footerLine: { borderTopWidth: hairline, borderTopColor: colors.border },
  note: { ...type.body, color: colors.textSecondary, textAlign: 'center' },
  middle: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    padding: spacing.page,
  },
  big: { ...type.largeTitle, fontSize: 32, lineHeight: 36, textAlign: 'center' },
  date: { gap: 2 },
  mealName: { ...type.meta, marginTop: 6 },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  rowText: { flex: 1, minWidth: 0 },
  dish: { fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 22, color: colors.ink },
  removed: { color: colors.textSecondary },
  struck: { textDecorationLine: 'line-through' },
  gap: {
    width: 52,
    height: 52,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.outline,
  },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  actionText: { fontFamily: fonts.sansBold, fontSize: 15, lineHeight: 20, color: colors.accent },
});
