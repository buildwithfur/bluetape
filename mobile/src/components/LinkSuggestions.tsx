import { wikiTargetKey } from '@bluetape/core/wiki';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LinkedText } from '../linkedText';
import { linkIcon } from '../links';
import { tallText } from '../text';
import { colors, fonts, hairline, spacing, type } from '../theme';
import { LineIcon } from './LineIcon';

const KINDS = {
  item: { label: 'link.note', color: colors.backgroundAlt },
  rule: { label: 'link.rule', color: colors.kraft },
  recipe: { label: 'link.recipe', color: colors.tapeYellow },
} as const;

/** Notes, house rules and recipes that the words being typed could link to. */
export function LinkSuggestions({ field }: { field: LinkedText }) {
  const { t } = useTranslation();
  if (field.suggestions.length === 0) return null;
  return (
    <ScrollView
      accessibilityLabel={t('link.suggestions')}
      keyboardShouldPersistTaps="always"
      style={styles.list}
    >
      {field.suggestions.map((target) => {
        const kind = KINDS[target.type as keyof typeof KINDS];
        return (
          <Pressable
            key={wikiTargetKey(target)}
            accessibilityRole="button"
            onPress={() => field.pick(target)}
            style={({ pressed }) => [
              styles.row,
              pressed && { backgroundColor: colors.backgroundAlt },
            ]}
          >
            <View style={[styles.icon, { backgroundColor: kind.color }]}>
              <LineIcon name={linkIcon(target.type)} />
            </View>
            <Text numberOfLines={2} style={[styles.title, tallText(target.title, 17)]}>
              {target.title}
            </Text>
            <Text style={[type.meta, styles.kind]}>{t(kind.label)}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Three rows and a piece of the next, which shows that there are more.
  list: {
    flexGrow: 0,
    flexShrink: 0,
    maxHeight: 186,
    backgroundColor: colors.background,
    borderTopWidth: hairline,
    borderTopColor: colors.border,
  },
  row: {
    minHeight: 57,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: spacing.page,
    paddingVertical: 6,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 21, color: colors.ink },
  kind: { fontSize: 15 },
});
