import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { tallText } from '../text';
import { colors, fonts, radius, spacing } from '../theme';
import { LineIcon } from './LineIcon';

const TORN_WIDTH = 8;

/** A strip of tape stuck to the left edge of the screen and torn at the right. */
export function Tape({
  color,
  size = 'strip',
  children,
}: {
  color: string;
  /** `short` stops earlier; `label` is a thin one that names a group; `rule` holds a house rule. */
  size?: 'strip' | 'short' | 'label' | 'rule';
  children: ReactNode;
}) {
  return (
    <View style={[styles.strip, STRIP[size]]}>
      <View style={[styles.body, BODY[size], { backgroundColor: color }]}>{children}</View>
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

/** A button on a strip of tape, sharing its row evenly with any beside it. */
export function TapeButton({
  label,
  color,
  on,
  filled = false,
  busy = false,
  onPress,
}: {
  label: string;
  /** The tape it stands on. */
  color: string;
  on: string;
  /** The one that matters most. */
  filled?: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  const ink = filled ? color : on;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={[styles.button, { borderColor: on }, filled && { backgroundColor: on }]}
    >
      {busy ? (
        <ActivityIndicator color={ink} />
      ) : (
        <Text style={[styles.buttonText, { color: ink }, tallText(label, 16)]}>{label}</Text>
      )}
    </Pressable>
  );
}

/** A house rule on kraft tape. In a list the pin marks the ones on Today. */
export function RuleTape({
  title,
  detail,
  pin,
  lit = false,
}: {
  title: string;
  /** The start of what it says. */
  detail?: string;
  pin?: 'before' | 'after';
  lit?: boolean;
}) {
  const { t } = useTranslation();
  const small = pin === 'before';
  const icon = (
    <View
      accessible={!small}
      accessibilityRole="image"
      accessibilityLabel={small ? undefined : t('rule.onToday')}
    >
      <LineIcon name="pin" size={small ? 20 : 22} />
    </View>
  );
  return (
    <Tape color={lit ? colors.kraftSoft : colors.kraft} size={small ? 'label' : 'rule'}>
      <View style={styles.rule}>
        {small ? icon : null}
        <View style={styles.ruleWords}>
          <Text style={[small ? styles.ruleSmall : styles.ruleTitle, tallText(title, small ? 17 : 20)]}>
            {title}
          </Text>
          {detail ? (
            <Text numberOfLines={2} style={[styles.ruleDetail, tallText(detail, 15)]}>
              {detail}
            </Text>
          ) : null}
        </View>
        {pin === 'after' ? icon : null}
      </View>
    </Tape>
  );
}

const styles = StyleSheet.create({
  button: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 22, textAlign: 'center' },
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
  ruleBody: { minHeight: 64, paddingVertical: 12, paddingRight: spacing.page },
  rule: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  ruleWords: { flex: 1 },
  ruleTitle: { fontFamily: fonts.display, fontSize: 20, lineHeight: 23, color: colors.ink },
  ruleDetail: { fontFamily: fonts.sansMedium, fontSize: 15, lineHeight: 21, color: colors.ink },
  ruleSmall: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 22, color: colors.ink },
});

const STRIP = { strip: null, short: styles.short, label: styles.label, rule: styles.label };
const BODY = { strip: null, short: null, label: styles.labelBody, rule: styles.ruleBody };
