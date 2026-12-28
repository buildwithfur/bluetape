import { useTranslation } from 'react-i18next';
import { Alert, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { languageOptions, setLocale, type SupportedLocale } from '../i18n';
import { colors, radius, spacing, type } from '../theme';
import { LineIcon } from './LineIcon';
import { ui } from './ui';

/** Picks the app's language. */
export function LanguageSheet({
  open,
  onClose,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  /** Keeps the choice with the account, for someone signed in. */
  onChange?: (locale: SupportedLocale) => Promise<unknown>;
}) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();

  const choose = async (locale: SupportedLocale) => {
    onClose();
    try {
      await setLocale(locale);
      await onChange?.(locale);
    } catch {
      Alert.alert(t('settings.languageFailed'));
    }
  };

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel={t('action.close')} style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
        <Text accessibilityRole="header" style={styles.sheetTitle}>
          {t('settings.language')}
        </Text>
        {languageOptions.map((option) => {
          const selected = i18n.language === option.locale;
          return (
            <Pressable
              key={option.locale}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => void choose(option.locale)}
              style={ui.row}
            >
              <Text style={[ui.rowTitle, ui.rowText]}>{option.nativeName}</Text>
              {selected ? <LineIcon name="check" color={colors.accent} weight={2.8} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(12,26,48,0.4)' },
  sheet: {
    paddingTop: spacing.lg,
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    marginTop: -radius.md,
  },
  sheetTitle: { ...type.title, paddingHorizontal: spacing.page, paddingBottom: spacing.sm },
});
