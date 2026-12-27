import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { languageName, sameLanguage, type LanguageChoice } from '../recipeLanguage';
import { colors, fonts, radius, spacing, type } from '../theme';
import { LineIcon } from './LineIcon';

/** The globe on a recipe photo, showing the language being read. */
export function LanguageButton({
  locale,
  open,
  busy,
  onPress,
}: {
  locale: string;
  open: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const name = languageName(locale) ?? t('recipe.language.original');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('recipe.language.label')}, ${name}`}
      accessibilityState={{ expanded: open, busy }}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && { backgroundColor: colors.border }]}
    >
      {busy ? <ActivityIndicator size="small" color={colors.ink} /> : <LineIcon name="globe" />}
      <Text style={styles.buttonText}>{name}</Text>
    </Pressable>
  );
}

export function LanguageMenu({
  choices,
  locale,
  onPick,
}: {
  choices: LanguageChoice[];
  locale: string;
  onPick: (locale: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <View accessibilityRole="radiogroup" style={styles.menu}>
      {choices.map((choice) => {
        const checked = sameLanguage(choice.locale, locale);
        const kind = t(`recipe.language.${choice.kind}`);
        const name = languageName(choice.locale);
        return (
          <Pressable
            key={choice.locale}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            onPress={() => onPick(choice.locale)}
            style={({ pressed }) => [
              styles.choice,
              (checked || pressed) && { backgroundColor: colors.backgroundAlt },
            ]}
          >
            <View style={styles.choiceText}>
              <Text style={styles.name}>{name ?? kind}</Text>
              {name ? <Text style={type.meta}>{kind}</Text> : null}
            </View>
            {checked ? <LineIcon name="check" color={colors.accent} weight={2.8} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    paddingLeft: 12,
    paddingRight: spacing.md,
    borderRadius: radius.full,
    backgroundColor: colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  buttonText: { fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 24, color: colors.ink },
  menu: {
    width: 264,
    padding: 6,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    boxShadow: '0 10px 30px rgba(12, 26, 48, 0.28)',
  },
  choice: {
    minHeight: 62,
    paddingLeft: 14,
    paddingRight: 12,
    paddingVertical: spacing.sm,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  choiceText: { flex: 1, minWidth: 0 },
  name: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 24, color: colors.ink },
});
