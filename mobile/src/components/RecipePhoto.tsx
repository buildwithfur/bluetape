import { Image, type ImageStyle } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp } from 'react-native';
import { AuthedImage, frame } from './AuthedImage';

/** The saved photo, or the one linked from the source. `fallback` when neither loads. */
export function RecipePhoto({
  fileId,
  url,
  style,
  fallback,
}: {
  fileId: string | null | undefined;
  url: string | null | undefined;
  style: StyleProp<ImageStyle>;
  fallback: ReactNode;
}) {
  // By name, so a row that is reused for another recipe tries again.
  const [failed, setFailed] = useState<string[]>([]);
  const fail = (source: string) => setFailed((sources) => [...sources, source]);

  if (fileId && !failed.includes(fileId)) {
    return <AuthedImage fileId={fileId} style={style} onError={() => fail(fileId)} />;
  }
  if (url && !failed.includes(url)) {
    return (
      <View style={[frame, style]}>
        <Image
          source={{ uri: url }}
          contentFit="cover"
          transition={120}
          style={StyleSheet.absoluteFill}
          onError={() => fail(url)}
          accessibilityIgnoresInvertColors
        />
      </View>
    );
  }
  return fallback;
}
