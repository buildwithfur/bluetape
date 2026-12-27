import { useAuth } from '@clerk/expo';
import { Image, type ImageContentFit, type ImageStyle } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp } from 'react-native';
import { fileUrl } from '../api';
import { colors, radius } from '../theme';

/**
 * Private family photos are served with a bearer token, so the image source
 * gets an explicit Authorization header once Clerk hands us a token.
 */
export function AuthedImage({
  fileId,
  style,
  contentFit = 'cover',
}: {
  fileId: string | null | undefined;
  style?: StyleProp<ImageStyle>;
  contentFit?: ImageContentFit;
}) {
  const { getToken } = useAuth();
  const [headers, setHeaders] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    let cancelled = false;
    setHeaders(null);
    if (!fileId) return;

    void getToken()
      .then((token) => {
        if (!cancelled && token) setHeaders({ Authorization: `Bearer ${token}` });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [fileId, getToken]);

  if (!fileId) return <View style={[styles.placeholder, style]} />;

  return (
    <View style={[styles.frame, style]}>
      <Image
        source={headers ? { uri: fileUrl(fileId), headers } : undefined}
        contentFit={contentFit}
        transition={120}
        style={StyleSheet.absoluteFill}
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
    backgroundColor: colors.backgroundAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
  },
  placeholder: {
    backgroundColor: colors.backgroundAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
  },
});
