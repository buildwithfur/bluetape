import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';
import type { ReadingChoice } from '../reading';
import { colors, type } from '../theme';

/** Switches a page between the reader's language and the words as they were written. */
export function ReadingSwitch({ choice }: { choice: ReadingChoice }) {
  const { t } = useTranslation();
  if (!choice.offers) return null;
  return (
    <Pressable accessibilityRole="button" onPress={choice.change} style={styles.button}>
      <Text style={styles.label}>
        {t(choice.offers === 'original' ? 'reading.original' : 'reading.translation')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  label: { ...type.button, fontSize: 15, color: colors.accent },
});
