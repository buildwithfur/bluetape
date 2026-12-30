import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { TextInput } from './TextInput';
import { withTag } from '../meals';
import { colors, fonts, spacing } from '../theme';
import { Chips, Group } from './Choices';
import { LineIcon } from './LineIcon';
import { submitForMore } from '../keyboard';

export interface Tags {
  selected: string[];
  /** Typed but not added yet. */
  text: string;
}

/** Everything chosen, with text still in the box: an allergy must not get lost. */
export const allTags = ({ selected, text }: Tags): string[] => withTag(selected, text);

/** Suggested tags to switch on, and a box for others. */
export function TagField({
  label,
  suggestions,
  value,
  onChange,
}: {
  label: string;
  suggestions: string[];
  value: Tags;
  onChange: (value: Tags) => void;
}) {
  const { t } = useTranslation();
  const { selected, text } = value;
  const options = selected.reduce(withTag, suggestions);
  const add = () => onChange({ selected: allTags(value), text: '' });
  return (
    <Group label={label}>
      {options.length > 0 ? (
        <Chips
          options={options.map((tag) => ({ value: tag, label: tag }))}
          selected={selected}
          onToggle={(tag) =>
            onChange({
              text,
              selected: selected.includes(tag)
                ? selected.filter((item) => item !== tag)
                : [...selected, tag],
            })
          }
        />
      ) : null}
      <View style={styles.row}>
        <TextInput
          accessibilityLabel={label}
          placeholder={t('meals.other')}
          placeholderTextColor={colors.textSecondary}
          value={text}
          onChangeText={(next) => onChange({ selected, text: next })}
          onSubmitEditing={add}
          submitBehavior={submitForMore(text)}
          returnKeyType="done"
          maxLength={60}
          style={styles.input}
        />
        {text.trim() ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('action.add')}
            onPress={add}
            style={styles.add}
          >
            <LineIcon name="add" size={24} color={colors.textOnAccent} />
          </Pressable>
        ) : null}
      </View>
    </Group>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  input: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.outline,
    borderRadius: 14,
    fontFamily: fonts.sans,
    fontSize: 16,
    color: colors.ink,
  },
  add: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
});
