import type { FamilyContents } from '@bluetape/core/contracts';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, hairline, spacing, type } from '../theme';
import { Group } from './Choices';
import { DetailBar } from './DetailBar';
import { FormError, PillButton } from './form';
import { ui } from './ui';
import { closesKeyboard } from '../keyboard';

export interface Loss {
  label: string;
  value?: string | number;
}

/** What a family holds, as rows. */
export function useContentRows(): (contents: FamilyContents) => Loss[] {
  const { t } = useTranslation();
  return (contents) => [
    { label: t('search.tasks'), value: contents.tasks },
    { label: t('delete.shopping'), value: contents.shopping },
    { label: t('delete.meals'), value: contents.meals },
    { label: t('delete.notes'), value: contents.notes },
  ];
}

export function LossList({ title, rows }: { title: string; rows: Loss[] }) {
  return (
    <View>
      <Text accessibilityRole="header" style={styles.section}>
        {title}
      </Text>
      {rows.map(({ label, value }) => (
        <View key={label} style={styles.row}>
          <Text style={styles.label}>{label}</Text>
          {value === undefined ? null : <Text style={styles.value}>{value}</Text>}
        </View>
      ))}
    </View>
  );
}

/** Something that can't be brought back: what goes, a word to type, one button. */
export function DeletePage({
  title,
  warning,
  word,
  error,
  busy,
  onDelete,
  children,
}: {
  title: string;
  warning: string;
  /** Has to be typed first. */
  word: string;
  error: string | null;
  busy: boolean;
  onDelete: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const label = t('delete.typeConfirm', { word });
  return (
    <SafeAreaView style={ui.screen}>
      <KeyboardAvoidingView
        style={ui.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <DetailBar title={title} />
        <ScrollView contentContainerStyle={styles.content} {...closesKeyboard}>
          <Text style={styles.warning}>{warning}</Text>
          {children}
          <Group label={label}>
            <TextInput
              value={typed}
              onChangeText={setTyped}
              accessibilityLabel={label}
              autoCorrect={false}
              style={[ui.input, styles.input]}
            />
          </Group>
        </ScrollView>
        <View style={styles.footer}>
          <FormError message={error} />
          <PillButton
            tone="danger"
            label={title}
            disabled={typed.trim().toLowerCase() !== word.trim().toLowerCase()}
            busy={busy}
            onPress={onDelete}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 22, paddingHorizontal: spacing.page, paddingBottom: spacing.page },
  warning: { fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 24, color: colors.errorText },
  section: { ...type.section, marginBottom: 4 },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  label: {
    flexShrink: 1,
    fontFamily: fonts.sansSemiBold,
    fontSize: 17,
    lineHeight: 23,
    color: colors.ink,
  },
  value: { fontFamily: fonts.sansMedium, fontSize: 17, color: colors.textSecondary },
  input: { minHeight: 54, fontFamily: fonts.sansSemiBold, fontSize: 18 },
  footer: { gap: spacing.sm, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
