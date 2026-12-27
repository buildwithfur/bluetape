import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { colors, fonts, hairline, radius, spacing, type } from '../theme';
import { LineIcon } from './LineIcon';

/** The facts and settings at the end of a detail page. */
export function Rows({ children }: { children: ReactNode }) {
  return <View style={styles.rows}>{children}</View>;
}

export function ValueRow({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={styles.row}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.end}>
        <Text style={styles.value}>{value}</Text>
        {onPress ? <LineIcon name="next" size={20} /> : null}
      </View>
    </Pressable>
  );
}

export function SwitchRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <Text style={[styles.label, styles.fill]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.outline, true: colors.accent }}
        thumbColor={colors.background}
      />
    </View>
  );
}

/** A question before something is lost. Staying safe comes first. */
export function Confirm({
  question,
  detail,
  keep,
  action,
  busy = false,
  onKeep,
  onConfirm,
}: {
  question: string;
  /** What else goes with it. */
  detail?: string;
  /** Defaults to "Keep". */
  keep?: string;
  action: string;
  busy?: boolean;
  onKeep: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View accessibilityLiveRegion="polite" style={styles.confirm}>
      <View>
        <Text style={styles.label}>{question}</Text>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      </View>
      <View style={styles.answers}>
        <Pressable accessibilityRole="button" onPress={onKeep} style={styles.answer}>
          <Text style={styles.answerText}>{keep ?? t('action.keep')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={onConfirm}
          style={[styles.answer, styles.danger]}
        >
          <Text style={[styles.answerText, { color: colors.textOnAccent }]}>{action}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** The last row: an action that asks in place first. */
export function AskRow({
  label,
  danger = true,
  last = true,
  ...confirm
}: Omit<Parameters<typeof Confirm>[0], 'onKeep'> & {
  label: string;
  danger?: boolean;
  last?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (asking) {
    return (
      <View style={[styles.asking, !last && styles.line]}>
        <Confirm {...confirm} onKeep={() => setAsking(false)} />
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => setAsking(true)}
      style={[styles.row, last && styles.last]}
    >
      <Text style={[styles.label, danger && { color: colors.errorText }]}>{label}</Text>
    </Pressable>
  );
}

export function DeleteRow({
  question,
  busy,
  onDelete,
}: {
  question: string;
  busy: boolean;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  return (
    <AskRow
      label={t('action.delete')}
      question={question}
      action={t('action.delete')}
      busy={busy}
      onConfirm={onDelete}
    />
  );
}

const styles = StyleSheet.create({
  rows: { borderTopWidth: hairline, borderTopColor: colors.border },
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  last: { borderBottomWidth: 0 },
  fill: { flex: 1 },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 23, color: colors.ink },
  end: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  value: {
    flexShrink: 1,
    fontFamily: fonts.sansMedium,
    fontSize: 17,
    lineHeight: 23,
    color: colors.textSecondary,
  },
  confirm: { gap: 10 },
  detail: { ...type.body, color: colors.textSecondary },
  asking: { paddingVertical: 14 },
  line: { borderBottomWidth: hairline, borderBottomColor: colors.border },
  answers: { flexDirection: 'row', gap: 10 },
  answer: {
    flex: 1,
    minHeight: 50,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  danger: { borderColor: colors.errorText, backgroundColor: colors.errorText },
  answerText: { fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 22, color: colors.ink },
});
