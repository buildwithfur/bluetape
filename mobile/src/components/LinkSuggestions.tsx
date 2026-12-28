import { wikiTargetKey } from '@bluetape/core/wiki';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LinkedText } from '../linkedText';
import { tallText } from '../text';
import { colors, fonts, hairline, spacing, type } from '../theme';

const KIND = { item: 'link.note', rule: 'link.rule', recipe: 'link.recipe' } as const;

/** Notes, house rules and recipes that the words being typed could link to. */
export function LinkSuggestions({ field }: { field: LinkedText }) {
  const { t } = useTranslation();
  if (field.suggestions.length === 0) return null;
  return (
    <View accessibilityLabel={t('link.suggestions')} style={styles.list}>
      {field.suggestions.map((target, index) => (
        <Pressable
          key={wikiTargetKey(target)}
          accessibilityRole="button"
          onPress={() => field.pick(target)}
          style={({ pressed }) => [
            styles.row,
            index > 0 && styles.line,
            pressed && { backgroundColor: colors.backgroundAlt },
          ]}
        >
          <Text numberOfLines={1} style={[styles.title, tallText(target.title, 17)]}>
            {target.title}
          </Text>
          <Text style={type.meta}>{t(KIND[target.type as keyof typeof KIND])}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.md,
  },
  line: { borderTopWidth: hairline, borderTopColor: colors.border },
  title: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 23, color: colors.ink },
});
