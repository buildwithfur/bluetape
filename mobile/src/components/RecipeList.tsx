import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import type { Recipe } from '@bluetape/core/contracts';
import { colors, hairline, radius, spacing, type } from '../theme';
import { LineIcon } from './LineIcon';
import { RecipePhoto } from './RecipePhoto';

const SOURCE_LABEL: Record<string, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  website: 'Web',
};

/** A dish's photo, or a plate where there is none. */
export function DishPhoto({
  fileId,
  url,
  size,
}: {
  fileId: string | null | undefined;
  url: string | null | undefined;
  size: number;
}) {
  const shape = { width: size, height: size, borderRadius: Math.round(size * 0.27) };
  return (
    <RecipePhoto
      fileId={fileId}
      url={url}
      style={shape}
      fallback={
        <View style={[styles.plate, shape]}>
          <LineIcon name="meals" size={Math.round(size * 0.45)} color={colors.textSecondary} />
        </View>
      }
    />
  );
}

export function RecipeList({
  recipes,
  onSelect,
}: {
  recipes: Recipe[];
  onSelect: (recipe: Recipe) => void;
}) {
  const { t } = useTranslation();
  return recipes.map((recipe) => (
    <Pressable
      key={recipe.id}
      accessibilityRole="button"
      onPress={() => onSelect(recipe)}
      style={styles.row}
    >
      <DishPhoto
        fileId={recipe.sourceImageStorageId}
        url={recipe.sourceImageUrl}
        size={62}
      />
      <View style={styles.text}>
        <Text numberOfLines={2} style={type.rowTitle}>
          {recipe.title}
        </Text>
        <Text numberOfLines={1} style={type.meta}>
          {SOURCE_LABEL[recipe.sourceType] ?? recipe.sourceType}
          {` · ${recipe.sourceName ?? recipe.sourceDomain}`}
        </Text>
        <Text style={type.meta}>
          {t('recipe.counts', { ingredients: recipe.ingredientCount, steps: recipe.stepCount })}
        </Text>
      </View>
      <LineIcon name="next" size={20} color={colors.textSecondary} />
    </Pressable>
  ));
}

const styles = StyleSheet.create({
  plate: {
    backgroundColor: colors.backgroundAlt,
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: spacing.sm,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  text: { flex: 1, minWidth: 0, gap: 3 },
});
