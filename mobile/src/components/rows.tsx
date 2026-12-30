import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Text } from './Text';
import { colors, fonts, hairline, spacing } from '../theme';
import { Drawing } from './Empty';
import { Ask } from './form';
import { LineIcon, type LineIconName } from './LineIcon';

/** The facts and settings at the end of a detail page. */
export function Rows({ children }: { children: ReactNode }) {
  return <View style={styles.rows}>{children}</View>;
}

export function ValueRow({
  label,
  value = '',
  onPress,
}: {
  label: string;
  value?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={styles.row}
    >
      <Text style={[styles.label, styles.shrinks]}>{label}</Text>
      <View style={styles.end}>
        <Text style={styles.value}>{value}</Text>
        {onPress ? <LineIcon name="next" size={20} /> : null}
      </View>
    </Pressable>
  );
}

export function SwitchRow({
  label,
  drawing,
  value,
  onChange,
}: {
  label: string;
  /** Shown before the label. */
  drawing?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={[styles.row, drawing ? styles.drawn : null]}>
      {drawing ? <Drawing drawing={drawing} size={48} /> : null}
      <Text style={[styles.label, styles.fill, styles.wrapping]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.outline, true: colors.accent }}
        thumbColor={colors.background}
        style={styles.switch}
      />
    </View>
  );
}

/** Something to do with what the page shows, at once. */
export function ActionRow({
  label,
  icon,
  danger = false,
  onPress,
}: {
  label: string;
  icon?: LineIconName;
  danger?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.row, danger && styles.last]}
    >
      <Text style={[styles.label, danger && { color: colors.errorText }]}>{label}</Text>
      {icon ? <LineIcon name={icon} size={20} /> : null}
    </Pressable>
  );
}

/** The last row: an action that asks in place first. */
export function AskRow({
  label,
  danger = true,
  last = true,
  ...ask
}: Omit<Parameters<typeof Ask>[0], 'onKeep'> & {
  label: string;
  danger?: boolean;
  last?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (asking) {
    return (
      <View style={[styles.asking, !last && styles.line]}>
        <Ask {...ask} onKeep={() => setAsking(false)} />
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
      confirm={t('action.delete')}
      busy={busy}
      onConfirm={onDelete}
    />
  );
}

const styles = StyleSheet.create({
  // On iOS a switch otherwise sits at the top of its row.
  switch: { alignSelf: 'center' },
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
  drawn: { minHeight: 76 },
  last: { borderBottomWidth: 0 },
  fill: { flex: 1 },
  shrinks: { flexShrink: 1 },
  wrapping: { paddingVertical: 10 },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 23, color: colors.ink },
  end: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  value: {
    flexShrink: 1,
    fontFamily: fonts.sansMedium,
    fontSize: 17,
    lineHeight: 23,
    color: colors.textSecondary,
  },
  asking: { paddingVertical: 14 },
  line: { borderBottomWidth: hairline, borderBottomColor: colors.border },
});
