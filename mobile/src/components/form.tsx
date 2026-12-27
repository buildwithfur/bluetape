import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors, fonts, radius, spacing, type } from '../theme';

const ROLL_WIDTH = 390;
const ROLL_HEIGHT = 430;

/** The "b" of Bluetape, drawn as a roll with its loose end hanging from the top edge. */
export function TapeRoll({ height }: { height: number }) {
  return (
    <Svg
      width={(height * ROLL_WIDTH) / ROLL_HEIGHT}
      height={height}
      viewBox={`0 0 ${ROLL_WIDTH} ${ROLL_HEIGHT}`}
      accessible={false}
    >
      <Path d="M45 0h84v270H45z" fill={colors.accent} />
      <Circle cx={200} cy={262} r={155} fill={colors.accent} />
      <Path
        d="M45 0v262a155 155 0 0 0 155 155 155 155 0 0 1-119-155V0z"
        fill={colors.accentHover}
      />
      <Circle cx={200} cy={262} r={136} fill="none" stroke={colors.accentHover} strokeWidth={1.5} />
      <Circle cx={200} cy={262} r={122} fill="none" stroke={colors.accentHover} strokeWidth={1.5} />
      <Circle cx={200} cy={262} r={104} fill={colors.kraft} />
      <Circle cx={200} cy={262} r={94} fill={colors.background} />
    </Svg>
  );
}

/** Scrolling, keyboard-aware page for the forms that follow the welcome screen. */
export function FormScreen({
  title,
  description,
  onBack,
  children,
}: {
  title: string;
  description?: string;
  onBack?: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <SafeAreaView style={styles.fill}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('action.back')}
            onPress={onBack}
            style={styles.back}
          >
            <Ionicons name="chevron-back" size={26} color={colors.ink} />
          </Pressable>
        ) : null}
        <ScrollView
          contentContainerStyle={styles.form}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={type.largeTitle}>
              {title}
            </Text>
            {description ? <Text style={styles.description}>{description}</Text> : null}
          </View>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** The top of a screen that opens over another one. */
export function ModalHeader({
  title,
  onClose,
  icon = 'close',
}: {
  title: string;
  onClose: () => void;
  icon?: 'close' | 'chevron-back';
}) {
  const { t } = useTranslation();
  const button = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(icon === 'close' ? 'action.close' : 'action.back')}
      onPress={onClose}
      style={styles.modalClose}
    >
      <Ionicons name={icon} size={24} color={colors.ink} />
    </Pressable>
  );
  return (
    <View style={styles.modalHeader}>
      {icon === 'chevron-back' ? button : null}
      <Text accessibilityRole="header" style={styles.modalTitle}>
        {title}
      </Text>
      {icon === 'close' ? button : null}
    </View>
  );
}

export function PillButton({
  label,
  onPress,
  tone = 'solid',
  busy = false,
  disabled = false,
  icon,
}: {
  label: string;
  onPress: () => void;
  tone?: 'solid' | 'accent' | 'outline';
  busy?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
}) {
  const textColor = tone === 'outline' ? colors.ink : colors.textOnAccent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        PILL[tone].rest,
        pressed && PILL[tone].pressed,
        disabled && !busy && styles.pillDisabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <>
          {icon}
          <Text style={[styles.pillText, { color: textColor }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.link}>
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

export function Field({
  label,
  trailing,
  ...input
}: TextInputProps & { label: string; trailing?: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.textTertiary}
          {...input}
          style={styles.input}
        />
        {trailing}
      </View>
    </View>
  );
}

/** A named part of a form. */
export function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupLabel}>{label}</Text>
      {children}
    </View>
  );
}

/** Any number of options, wrapping onto new lines. */
export function Chips<T extends string>({
  options,
  selected,
  onToggle,
}: {
  options: Array<{ value: T; label: string }>;
  selected: readonly T[];
  onToggle: (value: T) => void;
}) {
  return (
    <View style={styles.chips}>
      {options.map(({ value, label }) => {
        const checked = selected.includes(value);
        return (
          <Pressable
            key={value}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            onPress={() => onToggle(value)}
            style={[styles.choice, styles.chip, checked && styles.choiceSelected]}
          >
            <Text style={[styles.choiceText, checked && { color: colors.textOnAccent }]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** One of a few options, side by side. */
export function Choices<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.choices}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[styles.choice, selected && styles.choiceSelected]}
          >
            <Text style={[styles.choiceText, selected && { color: colors.textOnAccent }]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  back: { width: 48, height: 48, marginLeft: 12, alignItems: 'center', justifyContent: 'center' },
  form: {
    flexGrow: 1,
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },
  heading: { gap: 6, marginBottom: spacing.sm },
  description: { ...type.body, color: colors.textSecondary },
  pill: {
    minHeight: 56,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  pillSolid: { backgroundColor: colors.ink },
  pillSolidPressed: { backgroundColor: colors.ink700 },
  pillAccent: { backgroundColor: colors.accent },
  pillAccentPressed: { backgroundColor: colors.accentHover },
  pillOutline: { borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.background },
  pillOutlinePressed: { backgroundColor: colors.surfaceActive },
  pillDisabled: { opacity: 0.45 },
  pillText: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  linkText: { ...type.button, color: colors.accent, textAlign: 'center' },
  field: { gap: 6 },
  label: { ...type.button, color: colors.ink },
  inputRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.backgroundAlt,
  },
  input: {
    flex: 1,
    minHeight: 56,
    paddingHorizontal: spacing.md,
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 17,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.page,
    paddingTop: spacing.md,
  },
  modalTitle: { ...type.largeTitle, flex: 1, fontSize: 30, lineHeight: 36 },
  modalClose: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.backgroundAlt,
  },
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { flexGrow: 0, flexShrink: 1, flexBasis: 'auto', paddingHorizontal: 15 },
  groupLabel: { fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  choices: { flexDirection: 'row', gap: spacing.sm },
  choice: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  choiceSelected: { borderColor: colors.ink, backgroundColor: colors.ink },
  choiceText: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.ink,
    textAlign: 'center',
  },
  error: { ...type.body, color: colors.errorText },
});

const PILL = {
  solid: { rest: styles.pillSolid, pressed: styles.pillSolidPressed },
  accent: { rest: styles.pillAccent, pressed: styles.pillAccentPressed },
  outline: { rest: styles.pillOutline, pressed: styles.pillOutlinePressed },
};
