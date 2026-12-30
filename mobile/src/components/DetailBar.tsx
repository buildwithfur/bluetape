import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { spacing, type } from '../theme';
import { RoundButton } from './ui';

/** The top of a screen that opens from another one. */
export function DetailBar({ title, right }: { title?: string; right?: ReactNode }) {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <View style={styles.bar}>
      <RoundButton icon="back" label={t('action.back')} onPress={() => router.back()} />
      {title ? (
        <Text
          accessibilityRole="header"
          numberOfLines={2}
          maxFontSizeMultiplier={1.3}
          style={styles.title}
        >
          {title}
        </Text>
      ) : null}
      <View style={styles.right}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: spacing.page,
    paddingTop: 12,
    paddingBottom: spacing.sm,
  },
  right: { flexShrink: 1, flexDirection: 'row', gap: spacing.sm, marginLeft: 'auto' },
  title: { ...type.largeTitle, flex: 1, fontSize: 32, lineHeight: 36 },
});
