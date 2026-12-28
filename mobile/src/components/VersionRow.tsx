import * as Application from 'expo-application';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, Pressable, StyleSheet, Text } from 'react-native';
import { colors, fonts, spacing } from '../theme';
import { useCopy } from '../useCopy';
import { LineIcon } from './LineIcon';

/** What to quote when asking for help: the app's version and who is using it. */
export function VersionRow({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const { copied, copy } = useCopy();
  const version = `${Application.nativeApplicationVersion ?? '–'} (${Application.nativeBuildVersion ?? '–'})`;
  const line = (id: string) => t('family.version', { version, id });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('action.copy')}: ${line(userId)}`}
      onPress={() => {
        copy(line(userId));
        AccessibilityInfo.announceForAccessibility(t('invite.copied'));
      }}
      style={styles.row}
    >
      {/* The end of the ID tells people apart. The whole of it is copied. */}
      <Text style={styles.text}>{copied ? t('invite.copied') : line(userId.slice(-6))}</Text>
      <LineIcon name="copy" size={18} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    paddingHorizontal: spacing.page,
  },
  text: { fontFamily: fonts.sansMedium, fontSize: 15, lineHeight: 20, color: colors.textSecondary },
});
