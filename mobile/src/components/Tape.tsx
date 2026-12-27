import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { colors, fonts, spacing } from '../theme';

const TORN_WIDTH = 8;

/** A strip of tape stuck to the left edge of the screen and torn at the right. */
export function Tape({
  color,
  size = 'strip',
  children,
}: {
  color: string;
  /** `short` stops earlier; `label` is a thin one that names a group. */
  size?: 'strip' | 'short' | 'label';
  children: ReactNode;
}) {
  return (
    <View style={[styles.strip, size === 'short' && styles.short, size === 'label' && styles.label]}>
      <View style={[styles.body, size === 'label' && styles.labelBody, { backgroundColor: color }]}>{children}</View>
      <View style={styles.torn}>
        <Svg width="100%" height="100%" viewBox="0 0 8 100" preserveAspectRatio="none">
          <Polygon
            points="0,0 8,0 3,9 7,20 1,31 6,43 0,55 5,66 1,78 7,89 3,100 0,100"
            fill={color}
          />
        </Svg>
      </View>
    </View>
  );
}

/** A house rule on kraft tape. */
export function RuleTape({ title, label }: { title: string; label: string }) {
  return (
    <Tape color={colors.kraft}>
      <View style={styles.rule}>
        <Text style={styles.ruleTitle}>{title}</Text>
        <Text style={styles.ruleLabel}>{label}</Text>
      </View>
    </Tape>
  );
}

const styles = StyleSheet.create({
  strip: { marginRight: 14, paddingRight: TORN_WIDTH },
  short: { marginRight: 44 },
  label: { marginRight: spacing.page },
  body: {
    minHeight: 68,
    paddingVertical: 14,
    paddingLeft: spacing.page,
    paddingRight: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  labelBody: { minHeight: 46, paddingVertical: 8, paddingRight: spacing.page },
  // Overlaps the strip by a hair so no gap shows between them.
  torn: { position: 'absolute', top: 0, bottom: 0, right: 0, width: TORN_WIDTH + 0.5 },
  rule: { flex: 1, gap: 2 },
  ruleTitle: { fontFamily: fonts.display, fontSize: 22, lineHeight: 26, color: colors.ink },
  ruleLabel: { fontFamily: fonts.sansMedium, fontSize: 15, lineHeight: 20, color: colors.ink },
});
