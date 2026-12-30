import { Image, type ImageContentFit, type ImageSource, type ImageStyle } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp } from 'react-native';
import { imageSource } from '../api';
import { colors, radius } from '../theme';

/** A photo that only its family may see, or one kept on this phone. */
export function AuthedImage({
  fileId,
  style,
  contentFit = 'cover',
  onError,
}: {
  fileId: string | null | undefined;
  style?: StyleProp<ImageStyle>;
  contentFit?: ImageContentFit;
  onError?: () => void;
}) {
  const [source, setSource] = useState<ImageSource | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSource(null);
    if (!fileId) return;

    void imageSource(fileId)
      .then((found) => {
        if (!cancelled) setSource(found);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [fileId]);

  if (!fileId) return <View style={[frame, style]} />;

  return (
    <View style={[frame, style]}>
      <Image
        source={source}
        contentFit={contentFit}
        transition={120}
        style={StyleSheet.absoluteFill}
        onError={onError}
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}

/** Holds a photo, and its place while it loads. */
export const { frame } = StyleSheet.create({
  frame: {
    overflow: 'hidden',
    backgroundColor: colors.backgroundAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
  },
});
