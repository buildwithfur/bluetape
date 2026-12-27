import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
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

export function Hairline({ inset = 0 }: { inset?: number }) {
  return <View style={[styles.hairline, { marginLeft: inset }]} />;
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

export function Chevron() {
  return <Ionicons name="chevron-forward" size={17} color={colors.textDisabled} />;
}

export function InlineAddRow({
  placeholder,
  accessibilityLabel,
  onAdd,
  disabled,
}: {
  placeholder: string;
  accessibilityLabel: string;
  onAdd: (value: string) => Promise<unknown>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const trimmed = value.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onAdd(trimmed);
      setValue('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={() => setOpen(true)}
        style={styles.addRow}
      >
        <View style={styles.addPlus}>
          <Ionicons name="add" size={15} color={colors.accentText} />
        </View>
        <Text style={styles.addRowText}>{placeholder}</Text>
      </Pressable>
    );
  }

  return (
    <View>
      <View style={styles.addInputRow}>
        <View style={styles.addPlus}>
          <Ionicons name="add" size={15} color={colors.accentText} />
        </View>
        <TextInput
          autoFocus
          value={value}
          onChangeText={setValue}
          onSubmitEditing={submit}
          editable={!busy && !disabled}
          placeholder={placeholder}
          placeholderTextColor={colors.textTertiary}
          returnKeyType="done"
          accessibilityLabel={accessibilityLabel}
          style={styles.addInput}
        />
        {busy ? <ActivityIndicator size="small" color={colors.accentText} /> : null}
      </View>
      {error ? <Text style={styles.inlineError}>{error}</Text> : null}
      <Pressable onPress={() => setOpen(false)} style={styles.addCancel} accessibilityRole="button">
        <Text style={styles.addCancelText}>Cancel</Text>
      </Pressable>
    </View>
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
      <Text style={styles.stateText}>{message ?? (kind === 'error' ? 'Something went wrong.' : 'Nothing here yet.')}</Text>
      {kind === 'error' && onRetry ? <TextButton label="Try again" onPress={onRetry} /> : null}
    </View>
  );
}

export function MetaText({
  children,
  style,
}: {
  children: string;
  style?: StyleProp<TextStyle>;
}) {
  return <Text style={[type.meta, style]}>{children}</Text>;
}

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.page },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center' },
  rowTitle: { ...type.rowTitle, flexShrink: 1 },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  whiteInput: {
    backgroundColor: colors.surfaceFloating,
    borderWidth: hairline,
    borderColor: colors.border,
    borderRadius: radius.xs,
    color: colors.ink,
    minHeight: 44,
    paddingHorizontal: 12,
    fontSize: 15,
    fontFamily: type.body.fontFamily,
  },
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
  addRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: hairline,
    borderTopColor: colors.borderSubtle,
  },
  addRowText: { ...type.rowTitle, color: colors.textTertiary },
  addPlus: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.accentSoft,
    backgroundColor: colors.accentBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addInputRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: hairline,
    borderTopColor: colors.borderSubtle,
  },
  addInput: {
    flex: 1,
    minHeight: 44,
    color: colors.ink,
    fontFamily: type.body.fontFamily,
    fontSize: 15,
  },
  addCancel: { minHeight: 40, justifyContent: 'center' },
  addCancelText: { ...type.meta, color: colors.textTertiary },
  inlineError: { ...type.meta, color: colors.errorText, marginBottom: spacing.sm },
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
    backgroundColor: colors.orange800,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  primaryButtonDisabled: { opacity: 0.45 },
  primaryButtonText: { ...type.button, color: colors.textOnAccent },
  textButton: { ...type.meta, color: colors.ink700, fontSize: 12, paddingVertical: 6 },
  avatar: {
    backgroundColor: colors.navy100,
    borderWidth: hairline,
    borderColor: colors.navy200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.ink, fontFamily: type.title.fontFamily, fontWeight: '600' },
  state: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xxl,
  },
  stateText: { ...type.body, color: colors.textTertiary, textAlign: 'center' },
});

