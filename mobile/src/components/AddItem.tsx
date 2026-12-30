import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { TextInput } from './TextInput';
import { submitForMore } from '../keyboard';
import type { LinkedText } from '../linkedText';
import { colors, spacing } from '../theme';
import { LineIcon } from './LineIcon';
import { LinkPicker } from './LinkPicker';
import { Text } from './Text';
import { ui } from './ui';

/** The field and button that add one thing to a list. */
export function AddItem({
  field,
  busy,
  failed,
  onAdd,
}: {
  field: LinkedText;
  busy: boolean;
  failed: boolean;
  onAdd: () => void;
}) {
  const { t } = useTranslation();
  const written = field.text.trim();
  return (
    <>
      <View style={styles.add}>
        <TextInput
          {...field.input}
          onSubmitEditing={onAdd}
          submitBehavior={submitForMore(field.text)}
          placeholder={t('shopping.addItem')}
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel={t('shopping.addItem')}
          returnKeyType="done"
          style={[ui.input, styles.input]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('action.add')}
          onPress={onAdd}
          accessibilityState={{ disabled: !written }}
          style={({ pressed }) => [
            styles.addButton,
            // One blue + at a time: the bar has its own.
            !written && !busy && { backgroundColor: colors.backgroundAlt },
            pressed && written && { backgroundColor: colors.accentHover },
          ]}
        >
          {busy ? (
            <ActivityIndicator color={colors.textOnAccent} />
          ) : (
            <LineIcon
              name="add"
              size={24}
              color={written ? colors.textOnAccent : colors.ink}
              weight={2.5}
            />
          )}
        </Pressable>
      </View>
      {field.asking || field.linked.length > 0 || field.matches.length > 0 ? (
        <View style={styles.suggestions}>
          <LinkPicker field={field} />
        </View>
      ) : null}
      {failed ? (
        <Text accessibilityRole="alert" style={ui.error}>
          {t('shopping.addFailed')}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  add: { flexDirection: 'row', gap: spacing.sm, paddingTop: 12, paddingHorizontal: spacing.page },
  suggestions: { paddingTop: spacing.sm, paddingHorizontal: spacing.page },
  input: { flex: 1, minWidth: 0 },
  addButton: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
});
