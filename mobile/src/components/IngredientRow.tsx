import { COMMON_ITEM } from '@bluetape/core/wiki';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { commonIngredient, readIngredient, type ReadLine } from '../ingredient';
import { linkHref } from '../links';
import { usePictures } from '../pictures';
import type { LineState } from '../recipeShopping';
import { plainText, tallText } from '../text';
import { colors, fonts, hairline, spacing, type } from '../theme';
import { ShoppingToggle } from './ShoppingToggle';
import { PictureFrame } from './ThingPicture';
import { ui } from './ui';

/** One ingredient: its picture, what the reader calls it, how it was saved, and how much. */
export function IngredientRow({
  line: { name, amount, original },
  saved,
  shopping,
}: {
  line: ReadLine;
  /** The line as it is stored, links included. */
  saved: string;
  /** Left out when the line has no counterpart among the saved ones. */
  shopping?: { state: LineState; onPress: () => void };
}) {
  const router = useRouter();
  const { ofName } = usePictures();
  const item = commonIngredient(readIngredient(plainText(saved)).name);
  // A line that links to something of the family's shows that.
  const picture = ofName(item ? item.names.en : saved);

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole={item ? 'button' : 'text'}
        disabled={!item}
        onPress={() => item && router.push(linkHref({ id: item.id, type: COMMON_ITEM }))}
        style={styles.thing}
      >
        <PictureFrame picture={picture} style={styles.picture} />
        <View style={ui.rowText}>
          <Text style={[styles.name, tallText(name, 18)]}>{name}</Text>
          {original ? (
            <Text style={[styles.original, tallText(original, 15)]}>{original}</Text>
          ) : null}
        </View>
        {amount ? <Text style={[styles.amount, tallText(amount, 17)]}>{amount}</Text> : null}
      </Pressable>
      {shopping ? <ShoppingToggle name={name} {...shopping} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  thing: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 },
  picture: { width: 60, height: 60, borderRadius: 13 },
  name: { fontFamily: fonts.sansSemiBold, fontSize: 18, lineHeight: 23, color: colors.ink },
  original: { ...type.meta, fontSize: 15, lineHeight: 20 },
  amount: {
    maxWidth: '36%',
    fontFamily: fonts.sansSemiBold,
    fontSize: 17,
    lineHeight: 23,
    color: colors.ink,
    textAlign: 'right',
  },
});
