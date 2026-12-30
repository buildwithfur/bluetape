import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import type { Recipe } from '@bluetape/core/contracts';
import { colors, fonts, radius, spacing, type } from '../theme';
import { useLargeText } from '../largeText';
import { LineIcon } from './LineIcon';
import { LitView, type Lit } from './Lit';
import { RecipePhoto } from './RecipePhoto';

function Photo({ recipe, height, plain }: { recipe: Recipe; height: number; plain: string }) {
  const shape = { width: '100%', height, borderWidth: 0 } as const;
  return (
    <RecipePhoto
      fileId={recipe.sourceImageStorageId}
      url={recipe.sourceImageUrl}
      style={shape}
      fallback={
        <View style={[shape, styles.noPhoto, { backgroundColor: plain }]}>
          <LineIcon name="meals" size={48} weight={1.6} />
        </View>
      }
    />
  );
}

/** The saved recipe planned for tonight. */
export function TonightCard({ recipe, onOpen }: { recipe: Recipe; onOpen: () => void }) {
  const { t } = useTranslation();
  const large = useLargeText();
  return (
    <Pressable accessibilityRole="button" onPress={onOpen} style={styles.tonight}>
      <Photo recipe={recipe} height={140} plain={colors.tapeYellow} />
      <View style={styles.tonightText}>
        <View style={styles.fill}>
          <Text numberOfLines={large ? undefined : 2} style={type.title}>
            {recipe.title}
          </Text>
          <Text style={styles.when}>{t('meals.tonight')}</Text>
        </View>
        <LineIcon name="next" size={24} />
      </View>
    </Pressable>
  );
}

/** Saved recipes, two to a row, or one when the text is very large. */
export function RecipeGrid({
  recipes,
  litFor,
  onOpen,
}: {
  recipes: Recipe[];
  litFor: (recipe: Recipe) => Lit | undefined;
  onOpen: (recipe: Recipe) => void;
}) {
  const { t } = useTranslation();
  const large = useLargeText();
  return (
    <View style={styles.grid}>
      {recipes.map((recipe) => (
        <LitView key={recipe.id} lit={litFor(recipe)} style={[styles.cell, large && { width: '100%' }]}>
          <Pressable accessibilityRole="button" onPress={() => onOpen(recipe)} style={styles.card}>
            <View style={styles.photo}>
              <Photo recipe={recipe} height={150} plain={colors.backgroundAlt} />
            </View>
            <View>
              <Text numberOfLines={large ? undefined : 3} style={styles.name}>
                {recipe.title}
              </Text>
              <Text style={type.meta}>
                {t('recipe.ingredientCount', { count: recipe.ingredientCount })}
              </Text>
            </View>
          </Pressable>
        </LitView>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  tonight: { borderRadius: 22, overflow: 'hidden', backgroundColor: colors.tapeYellow },
  tonightText: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 18,
  },
  when: { fontFamily: fonts.sansMedium, fontSize: 15, lineHeight: 20, color: colors.ink },
  // Cards sit in padding that lights up, so the grid reaches past the page's edge.
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -spacing.sm, rowGap: spacing.xs },
  cell: { width: '50%', borderRadius: 24, overflow: 'hidden' },
  card: { gap: spacing.sm, padding: spacing.sm },
  photo: { borderRadius: radius.md, overflow: 'hidden' },
  name: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 21, color: colors.ink },
});
