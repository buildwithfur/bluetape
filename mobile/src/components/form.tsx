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
import { RoundButton } from './ui';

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
  leading = icon === 'back',
}: {
  title: string;
  onClose: () => void;
  icon?: 'close' | 'back';
  /** Puts the button before the title. */
  leading?: boolean;
}) {
  const { t } = useTranslation();
  const button = (
    <RoundButton
      icon={icon}
      label={t(icon === 'close' ? 'action.close' : 'action.back')}
      onPress={onClose}
    />
  );
  return (
    <View style={styles.modalHeader}>
      {leading ? button : null}
      <Text accessibilityRole="header" style={styles.modalTitle}>
        {title}
      </Text>
      {leading ? null : button}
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
  tone?: 'solid' | 'accent' | 'outline' | 'danger';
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

/** A button that sits in a row or on a photo. */
export function SmallButton({
  label,
  tone = 'soft',
  icon,
  onPress,
}: {
  label: string;
  /** `plain` is white, to stand on a photo. */
  tone?: 'accent' | 'soft' | 'plain';
  icon?: ReactNode;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.small, SMALL[tone], pressed && styles.smallPressed]}
    >
      {icon}
      <Text style={[styles.smallText, tone === 'accent' && { color: colors.textOnAccent }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Asks before something is lost. Staying safe comes first. */
export function Ask({
  question,
  detail,
  keep,
  confirm,
  busy = false,
  onKeep,
  onConfirm,
}: {
  question: string;
  /** What else goes with it. */
  detail?: string;
  /** Defaults to "Keep". */
  keep?: string;
  confirm: string;
  busy?: boolean;
  onKeep: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.ask}>
      <View accessibilityLiveRegion="polite">
        <Text style={styles.question}>{question}</Text>
        {detail ? <Text style={styles.askDetail}>{detail}</Text> : null}
      </View>
      <View style={styles.answers}>
        <View style={styles.answer}>
          <PillButton tone="outline" label={keep ?? t('action.keep')} onPress={onKeep} />
        </View>
        <View style={styles.answer}>
          <PillButton tone="danger" label={confirm} busy={busy} onPress={onConfirm} />
        </View>
      </View>
    </View>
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
  pillDanger: { backgroundColor: colors.errorText },
  pillDangerPressed: { opacity: 0.85 },
  pillDisabled: { opacity: 0.45 },
  pillText: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  small: {
    minHeight: 44,
    paddingHorizontal: 18,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallPressed: { opacity: 0.7 },
  smallText: { fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 24, color: colors.ink },
  ask: { gap: 10 },
  question: { fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 23, color: colors.ink },
  askDetail: { ...type.body, color: colors.textSecondary },
  answers: { flexDirection: 'row', gap: 10 },
  answer: { flex: 1 },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  linkText: { ...type.button, color: colors.accent, textAlign: 'center' },
  field: { gap: 6 },
  label: { ...type.button, color: colors.ink },
  inputRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colors.outline,
    borderRadius: 14,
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
  error: { ...type.body, color: colors.errorText },
});

const PILL = {
  solid: { rest: styles.pillSolid, pressed: styles.pillSolidPressed },
  accent: { rest: styles.pillAccent, pressed: styles.pillAccentPressed },
  outline: { rest: styles.pillOutline, pressed: styles.pillOutlinePressed },
  danger: { rest: styles.pillDanger, pressed: styles.pillDangerPressed },
};

const SMALL = {
  accent: { backgroundColor: colors.accent },
  soft: { backgroundColor: colors.backgroundAlt },
  plain: { backgroundColor: colors.background },
};
