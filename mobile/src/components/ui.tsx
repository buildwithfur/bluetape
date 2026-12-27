import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, fonts, hairline, spacing, type } from '../theme';
import { LineIcon, type LineIconName } from './LineIcon';

/** The top of a tab. */
export function PageHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.pageHeader}>
      <Text accessibilityRole="header" numberOfLines={1} style={[type.largeTitle, styles.pageTitle]}>
        {title}
      </Text>
      {right}
    </View>
  );
}

export function RoundButton({
  icon,
  label,
  plain = false,
  onPress,
}: {
  icon: LineIconName;
  label: string;
  /** White, to stand on a photo. */
  plain?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.round,
        plain && { backgroundColor: colors.background },
        pressed && { backgroundColor: colors.border },
      ]}
    >
      <LineIcon name={icon} />
    </Pressable>
  );
}

/** A quiet button beside a title or under a field. */
export function SmallButton({
  label,
  icon,
  style,
  onPress,
}: {
  label: string;
  icon?: LineIconName;
  style?: StyleProp<ViewStyle>;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.small,
        pressed && { backgroundColor: colors.border },
        style,
      ]}
    >
      {icon ? <LineIcon name={icon} /> : null}
      <Text style={styles.smallText}>{label}</Text>
    </Pressable>
  );
}

export function SectionLabel({ title, aside }: { title: string; aside?: string }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={type.section}>
        {title}
      </Text>
      {aside ? <Text style={styles.aside}>{aside}</Text> : null}
    </View>
  );
}

/** A named row that opens something, or carries a value. */
export function LinkRow({
  label,
  value,
  danger = false,
  plain = false,
  onPress,
}: {
  label: string;
  value?: string;
  danger?: boolean;
  /** Without an arrow: it does something here instead of opening a page. */
  plain?: boolean;
  onPress: () => void;
}) {
  const color = danger ? colors.errorText : colors.ink;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.linkRow}>
      <Text style={[styles.linkLabel, { color }]}>{label}</Text>
      {value ? <Text style={styles.linkValue}>{value}</Text> : null}
      {plain ? null : <LineIcon name="next" size={20} color={color} />}
    </Pressable>
  );
}

export function CheckCircle({
  checked,
  onPress,
  label,
  color = colors.accent,
  ring = colors.outline,
  tick = colors.textOnAccent,
}: {
  checked: boolean;
  onPress: () => void;
  label: string;
  color?: string;
  ring?: string;
  tick?: string;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.checkTouch}
    >
      <View
        style={[
          styles.checkCircle,
          { borderColor: checked ? color : ring },
          checked && { backgroundColor: color },
        ]}
      >
        {checked ? <LineIcon name="check" size={18} color={tick} weight={3} /> : null}
      </View>
    </Pressable>
  );
}

export function Stepper({
  value,
  atLeast,
  onDecrease,
  onIncrease,
}: {
  value: string;
  atLeast: boolean;
  onDecrease: () => void;
  onIncrease: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('shopping.decreaseQuantity')}
        disabled={atLeast}
        onPress={onDecrease}
        style={[styles.stepperButton, atLeast && styles.faded]}
      >
        <LineIcon name="remove" size={24} />
      </Pressable>
      <Text accessibilityLiveRegion="polite" style={styles.stepperCount}>
        {value}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('shopping.increaseQuantity')}
        onPress={onIncrease}
        style={styles.stepperButton}
      >
        <LineIcon name="add" size={24} />
      </Pressable>
    </View>
  );
}

export function StateView({
  kind,
  message,
  onRetry,
}: {
  kind: 'loading' | 'empty' | 'error';
  message?: string;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  if (kind === 'loading') {
    return (
      <View style={styles.state}>
        <ActivityIndicator color={colors.textTertiary} />
      </View>
    );
  }

  return (
    <View style={styles.state}>
      <Text style={styles.stateText}>
        {message ?? t(kind === 'error' ? 'common.loadFailed' : 'common.empty')}
      </Text>
      {kind === 'error' && onRetry ? (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
          <Text style={styles.retryText}>{t('action.retry')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export const ui = StyleSheet.create({
  content: { paddingHorizontal: spacing.page },
  screen: { flex: 1, backgroundColor: colors.background },
  /** A line in a list: text in the middle, something at either end. */
  row: {
    minHeight: 58,
    marginHorizontal: spacing.page,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansMedium, fontSize: 17, lineHeight: 22, color: colors.ink },
  done: { color: colors.textSecondary, textDecorationLine: 'line-through' },
  input: {
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.outline,
    borderRadius: 14,
    backgroundColor: colors.background,
    fontFamily: fonts.sans,
    fontSize: 17,
    color: colors.ink,
  },
  error: {
    ...type.body,
    color: colors.errorText,
    marginHorizontal: spacing.page,
    marginTop: spacing.sm,
  },
});

const styles = StyleSheet.create({
  pageHeader: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: spacing.page,
    paddingTop: spacing.md,
    paddingBottom: 14,
  },
  pageTitle: { flexShrink: 1 },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.backgroundAlt,
  },
  small: {
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: colors.backgroundAlt,
  },
  smallText: { fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 22, color: colors.ink },
  section: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.page,
    marginTop: spacing.page,
    marginBottom: 2,
  },
  aside: { ...type.meta, fontSize: 15 },
  linkRow: {
    minHeight: 56,
    marginHorizontal: spacing.page,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  linkLabel: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 23 },
  linkValue: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.textSecondary },
  checkTouch: {
    width: 44,
    height: 44,
    marginLeft: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepperButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.backgroundAlt,
  },
  faded: { opacity: 0.4 },
  stepperCount: {
    minWidth: 44,
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 30,
    color: colors.ink,
  },
  state: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.page,
    paddingVertical: spacing.xxl,
  },
  stateText: { ...type.body, color: colors.textSecondary, textAlign: 'center' },
  retry: { minHeight: 44, justifyContent: 'center' },
  retryText: { ...type.button, color: colors.accent },
});
