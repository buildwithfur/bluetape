import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { BAR, useBarGap } from '../bar';
import { colors, fonts, spacing } from '../theme';
import { undo, useUndoable } from '../undo';

/** How much of the bottom of a view the keyboard covers. Null while it is closed. */
function useCovered() {
  const view = useRef<ComponentRef<typeof View>>(null);
  const [covered, setCovered] = useState<number | null>(null);
  useEffect(() => {
    const measure = (keyboardTop: number) =>
      view.current?.measureInWindow((_x, top, _width, height) =>
        setCovered(Math.max(0, top + height - keyboardTop)),
      );
    const open = Keyboard.isVisible() ? Keyboard.metrics() : undefined;
    if (open) measure(open.screenY);
    const shown = Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) =>
      measure(endCoordinates.screenY),
    );
    const hidden = Keyboard.addListener('keyboardDidHide', () => setCovered(null));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return { view, covered };
}

/** What was just deleted, for as long as that can be undone. */
export function UndoBar() {
  const { t } = useTranslation();
  const names = useUndoable();
  const gap = useBarGap();
  const { view, covered } = useCovered();
  const bottom = 12 + (covered ?? gap + BAR);
  return (
    <View ref={view} collapsable={false} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {names.length > 0 ? (
        <View accessibilityLiveRegion="polite" style={[styles.bar, { bottom }]}>
          <Text numberOfLines={2} style={styles.text}>
            {names.length === 1
              ? t('common.deleted', { name: names[0] })
              : t('shopping.deleted', { count: names.length })}
          </Text>
          <Pressable accessibilityRole="button" onPress={undo} style={styles.button}>
            <Text style={styles.undo}>{t('action.undo')}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 12,
    right: 12,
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
  text: {
    flex: 1,
    fontFamily: fonts.sansMedium,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textOnAccent,
  },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 14 },
  undo: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 23, color: colors.accentSoft },
});
