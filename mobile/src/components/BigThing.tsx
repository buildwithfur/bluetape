import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Picture } from '../pictures';
import { tallText } from '../text';
import { colors, fonts, spacing, type } from '../theme';
import { PictureFrame } from './ThingPicture';
import { RoundButton } from './ui';

/** Something to hold up in the shop: its picture and its names, as large as they fit. */
export function BigThing({
  picture,
  uploading = null,
  height,
  name,
  original,
  size,
  children,
}: {
  picture: Picture;
  /** A new picture on its way up. */
  uploading?: string | null;
  height: number;
  name: string;
  /** The name in the other language, when there is one. */
  original: string | null;
  size?: string | null;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { top } = useSafeAreaInsets();
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View>
        <PictureFrame picture={picture} iconSize={120} style={[styles.picture, { height }]} />
        {uploading ? (
          <View style={[StyleSheet.absoluteFill, styles.uploading]}>
            <Image source={{ uri: uploading }} style={[StyleSheet.absoluteFill, styles.faded]} />
            <ActivityIndicator color={colors.ink} />
          </View>
        ) : null}
        <View style={[styles.back, { top: top + 12 }]}>
          <RoundButton icon="back" label={t('action.back')} plain onPress={() => router.back()} />
        </View>
      </View>
      <View style={styles.content}>
        <View style={styles.names}>
          <Text accessibilityRole="header" style={[styles.name, tallText(name, 38)]}>
            {name}
          </Text>
          {original ? (
            <Text style={[styles.original, tallText(original, 26)]}>{original}</Text>
          ) : null}
          {size ? <Text style={styles.size}>{size}</Text> : null}
        </View>
        {children}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingBottom: spacing.xxl },
  picture: { width: '100%', borderRadius: 0 },
  uploading: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.backgroundAlt,
  },
  faded: { opacity: 0.4 },
  back: { position: 'absolute', left: spacing.page },
  content: { gap: spacing.md, paddingHorizontal: spacing.page, paddingTop: 22 },
  names: { gap: 4 },
  name: { ...type.largeTitle, fontSize: 38, lineHeight: 42 },
  original: { fontFamily: fonts.sansSemiBold, fontSize: 26, lineHeight: 32, color: colors.ink },
  size: { ...type.body, fontSize: 20, lineHeight: 27, color: colors.textSecondary },
});
