import Ionicons from '@expo/vector-icons/Ionicons';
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
import { colors, hairline, radius, spacing, type } from '../theme';

export function PageHeader({
  kicker,
  title,
  subtitle,
  right,
}: {
  kicker?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <View style={styles.pageHeader}>
      <View style={styles.pageHeaderText}>
        {kicker ? <Text style={styles.kicker}>{kicker}</Text> : null}
        <Text accessibilityRole="header" style={type.largeTitle}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {right ? <View style={styles.headerRight}>{right}</View> : null}
    </View>
  );
}

export function SectionLabel({ children }: { children: string }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

export function CheckCircle({
  checked,
  onPress,
  label,
}: {
  checked: boolean;
  onPress: () => void;
  label: string;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={styles.checkTouch}
    >
      <View style={[styles.checkCircle, checked && styles.checkCircleDone]}>
        {checked ? <Ionicons name="checkmark" size={13} color={colors.textOnAccent} /> : null}
      </View>
    </Pressable>
  );
}

export function Stepper({
  count,
  onDecrease,
  onIncrease,
  disabled,
}: {
  count: number;
  onDecrease: () => void;
  onIncrease: () => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Decrease quantity"
        disabled={disabled || count <= 1}
        onPress={onDecrease}
        style={styles.stepperButton}
      >
        <Ionicons name="remove" size={16} color={count <= 1 ? colors.textDisabled : colors.ink} />
      </Pressable>
      <Text style={styles.stepperCount}>{count}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Increase quantity"
        disabled={disabled}
        onPress={onIncrease}
        style={styles.stepperButton}
      >
        <Ionicons name="add" size={16} color={colors.ink} />
      </Pressable>
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      disabled={disabled || loading}
      onPress={onPress}
      style={[styles.primaryButton, (disabled || loading) && styles.primaryButtonDisabled, style]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors.textOnAccent} />
      ) : (
        <Text style={styles.primaryButtonText}>{label}</Text>
      )}
    </Pressable>
  );
}

export function TextButton({
  label,
  onPress,
  tone = 'ink',
}: {
  label: string;
  onPress: () => void;
  tone?: 'ink' | 'danger' | 'muted';
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={6}>
      <Text
        style={[
          styles.textButton,
          tone === 'danger' && { color: colors.errorText },
          tone === 'muted' && { color: colors.textTertiary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      <Text style={[styles.avatarText, { fontSize: size * 0.38 }]}>{initial}</Text>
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
      <Ionicons
        name={kind === 'error' ? 'alert-circle-outline' : 'leaf-outline'}
        size={22}
        color={colors.textTertiary}
      />
      <Text style={styles.stateText}>{message ?? t(kind === 'error' ? 'common.loadFailed' : 'common.empty')}</Text>
      {kind === 'error' && onRetry ? <TextButton label="Try again" onPress={onRetry} /> : null}
    </View>
  );
}

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.page },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center' },
});

const styles = StyleSheet.create({
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  pageHeaderText: { flex: 1, gap: 3 },
  kicker: {
    ...type.meta,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  subtitle: {
    ...type.body,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 2 },
  sectionLabel: {
    ...type.section,
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  hairline: {
    height: hairline,
    backgroundColor: colors.borderSubtle,
  },
  checkTouch: {
    width: 44,
    height: 44,
    marginLeft: -10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleDone: {
    backgroundColor: colors.successAccent,
    borderColor: colors.successAccent,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: hairline,
    borderColor: colors.border,
    borderRadius: radius.xs,
    backgroundColor: colors.surface,
  },
  stepperButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  stepperCount: {
    minWidth: 22,
    textAlign: 'center',
    fontFamily: type.meta.fontFamily,
    fontSize: 13,
    color: colors.ink,
  },
  primaryButton: {
    minHeight: 48,
    borderRadius: radius.xs,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  primaryButtonDisabled: { opacity: 0.45 },
  primaryButtonText: { ...type.button, color: colors.textOnAccent },
  textButton: { ...type.meta, color: colors.ink700, fontSize: 12, paddingVertical: 6 },
  avatar: {
    backgroundColor: colors.backgroundAlt,
    borderWidth: hairline,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.ink, fontFamily: type.title.fontFamily },
  state: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xxl,
  },
  stateText: { ...type.body, color: colors.textTertiary, textAlign: 'center' },
});
