import { Image, type ImageContentFit, type ImageSource, type ImageStyle } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp } from 'react-native';
import { fileUrl, getToken } from '../api';
import { colors, radius } from '../theme';

/**
 * Private family photos are served with a bearer token, so the image source
 * gets an explicit Authorization header once Clerk hands us a token.
 * `useAuth` returns a new `getToken` on every render, so an effect that depends
 * on it never stops: use the shared one.
 */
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

    void getToken()
      .then((token) => {
        if (cancelled || !token) return;
        setSource({ uri: fileUrl(fileId), headers: { Authorization: `Bearer ${token}` } });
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
