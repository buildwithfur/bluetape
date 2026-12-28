import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useLinkTargets } from '../api';
import { linkPlace } from '../links';
import { textParts, type TextPart } from '../text';
import { colors, fonts } from '../theme';
import { LineIcon } from './LineIcon';

/** Words whose family links and web links open. Goes inside a Text, and takes its style. */
export function LinkedWords({ parts }: { parts: TextPart[] }) {
  const router = useRouter();
  const targets = useLinkTargets().data;
  return parts.map(({ text, bold, target, url }, index) => {
    const place = target === undefined ? null : linkPlace(target, targets);
    const open = place
      ? () => router.push(place.href)
      : url === undefined
        ? undefined
        : () => void Linking.openURL(url).catch(() => undefined);
    return (
      <Text
        key={index}
        accessibilityRole={open ? 'link' : undefined}
        onPress={open}
        style={[
          bold && styles.bold,
          target !== undefined && styles.gone,
          open && styles.link,
        ]}
      >
        {text}
      </Text>
    );
  });
}

/** A title in a row that opens the task itself: links only show what they are. */
export function RowWords({ source, color }: { source: string; color: string }) {
  const targets = useLinkTargets().data;
  return textParts(source).map(({ text, target }, index) => {
    const place = target === undefined ? null : linkPlace(target, targets);
    return (
      <Text key={index}>
        {place ? (
          <View style={styles.icon}>
            <LineIcon name={place.icon} size={17} color={color} />
          </View>
        ) : null}
        {text}
      </Text>
    );
  });
}

const styles = StyleSheet.create({
  bold: { fontFamily: fonts.sansBold },
  gone: { color: colors.textSecondary },
  link: { color: colors.accent, textDecorationLine: 'underline' },
  // Drops it onto the line the letters stand on.
  icon: { paddingRight: 3, transform: [{ translateY: 3 }] },
});
