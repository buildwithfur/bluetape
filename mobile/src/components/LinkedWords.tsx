import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { useLinkTargets } from '../api';
import { linkPlace } from '../links';
import type { TextPart } from '../text';
import { colors, fonts } from '../theme';

/** Words whose family links and web links open. Goes inside a Text, and takes its style. */
export function LinkedWords({ parts }: { parts: TextPart[] }) {
  const router = useRouter();
  const targets = useLinkTargets().data;
  return parts.map(({ text, bold, target, url }, index) => {
    const place = target === undefined ? null : linkPlace(target, text, targets);
    const linked = url !== undefined || place;
    return (
      <Text
        key={index}
        accessibilityRole={linked ? 'link' : undefined}
        onPress={
          url !== undefined
            ? () => void Linking.openURL(url).catch(() => undefined)
            : place
              ? () => router.push(place)
              : undefined
        }
        style={[
          bold && styles.bold,
          linked && styles.link,
          place?.pathname === '/notes/new' && styles.missing,
        ]}
      >
        {text}
      </Text>
    );
  });
}

const styles = StyleSheet.create({
  bold: { fontFamily: fonts.sansBold },
  link: { color: colors.accentText, textDecorationLine: 'underline' },
  missing: { textDecorationStyle: 'dashed' },
});
