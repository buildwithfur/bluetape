import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, spacing } from '../theme';
import { undo, useUndoable } from '../undo';

/** What was just deleted, for as long as that can be undone. */
export function UndoBar() {
  const { t } = useTranslation();
  const names = useUndoable();
  if (names.length === 0) return null;
  return (
    <View accessibilityLiveRegion="polite" style={styles.bar}>
      <Text numberOfLines={2} style={styles.text}>
        {names.length === 1
          ? t('common.deleted', { name: names[0] })
          : t('shopping.deleted', { count: names.length })}
      </Text>
      <Pressable accessibilityRole="button" onPress={undo} style={styles.button}>
        <Text style={styles.undo}>{t('action.undo')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: spacing.lg,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.page,
    paddingRight: spacing.sm,
    paddingVertical: 4,
    borderRadius: 16,
    backgroundColor: colors.ink,
    boxShadow: '0 6px 18px rgba(12, 26, 48, 0.25)',
  },
  text: { flex: 1, fontFamily: fonts.sansMedium, fontSize: 16, lineHeight: 22, color: colors.textOnAccent },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 14 },
  undo: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 23, color: colors.accentSoft },
});
