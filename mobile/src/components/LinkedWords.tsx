import * as Linking from 'expo-linking';
import { StyleSheet } from 'react-native';
import { Text } from './Text';
import type { TextPart } from '../text';
import { colors, fonts } from '../theme';

/**
 * Words whose web links open. What the family linked reads as plain words, and stands below as a
 * card. Goes inside a Text, and takes its style.
 */
export function LinkedWords({ parts }: { parts: TextPart[] }) {
  return parts.map(({ text, bold, url }, index) => (
    <Text
      key={index}
      accessibilityRole={url ? 'link' : undefined}
      onPress={url ? () => void Linking.openURL(url).catch(() => undefined) : undefined}
      style={[bold && styles.bold, url !== undefined && styles.link]}
    >
      {text}
    </Text>
  ));
}

const styles = StyleSheet.create({
  bold: { fontFamily: fonts.sansBold },
  link: { color: colors.accent, textDecorationLine: 'underline' },
});
