import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { languageName, sameLanguage, type LanguageChoice } from '../recipeLanguage';
import { colors, fonts, radius, spacing, type } from '../theme';
import { LineIcon } from './LineIcon';

/** The globe that shows the language being read. */
export function LanguageButton({
  locale,
  open,
  busy,
  tone = 'plain',
  onPress,
}: {
  locale: string;
  open: boolean;
  busy: boolean;
  /** `plain` is white, to stand on a photo. */
  tone?: 'soft' | 'plain';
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
      style={({ pressed }) => [
        styles.button,
        tone === 'soft' && { backgroundColor: colors.backgroundAlt },
        pressed && { backgroundColor: colors.border },
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={colors.ink} /> : <LineIcon name="globe" />}
      <Text numberOfLines={1} style={styles.buttonText}>
        {/* "Bahasa" means language, and leaves no room for Edit on a small phone. */}
        {name.replace(/^Bahasa /, '')}
      </Text>
    </Pressable>
  );
}

function LanguageMenu({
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

/** The menu under the globe, over the page. Goes last in a screen that starts below the notch. */
export function LanguageMenuOver({
  choices,
  locale,
  onPick,
  onClose,
}: {
  choices: LanguageChoice[];
  locale: string;
  onPick: (locale: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('action.close')}
        onPress={onClose}
        style={StyleSheet.absoluteFill}
      />
      <SafeAreaView edges={['top']} pointerEvents="box-none" style={styles.over}>
        <LanguageMenu
          choices={choices}
          locale={locale}
          onPick={(next) => {
            onClose();
            onPick(next);
          }}
        />
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  over: { position: 'absolute', top: 68, right: spacing.page },
  button: {
    flexShrink: 1,
    minHeight: 44,
    paddingLeft: 12,
    paddingRight: spacing.md,
    borderRadius: radius.full,
    backgroundColor: colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  buttonText: { flexShrink: 1, fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 24, color: colors.ink },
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
