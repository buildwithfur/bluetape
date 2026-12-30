import type { StyleProp, TextStyle } from 'react-native';
import { useLargeText } from '../largeText';
import { breakable, tallText } from '../text';
import { Text } from './Text';

/**
 * A name under someone's roll. Burmese takes a second line: iPhones cut it off
 * where they would make other names smaller, and don't see where it can break.
 */
export function PersonName({
  name,
  shrink = false,
  style,
}: {
  name: string;
  /** Makes a long name smaller at any text size, not only at the largest ones. */
  shrink?: boolean;
  style: StyleProp<TextStyle>;
}) {
  const large = useLargeText();
  return (
    <Text
      numberOfLines={tallText(name, 1) ? 2 : 1}
      adjustsFontSizeToFit={shrink || large}
      minimumFontScale={0.6}
      maxFontSizeMultiplier={1.6}
      style={style}
    >
      {breakable(name)}
    </Text>
  );
}
