import { commonItem, commonTitle } from '@bluetape/core/items';
import { COMMON_ITEM } from '@bluetape/core/wiki';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLinkTargets } from '../api';
import { linkedThing, linkHref, linksOf } from '../links';
import { tallText } from '../text';
import { colors, fonts, spacing, type } from '../theme';
import { LineIcon } from './LineIcon';
import { ThingPicture } from './ThingPicture';
import { ui } from './ui';

/**
 * What a page's text links to, as pictures to open. Each has its name as it is read, over the name
 * as it was written.
 */
export function LinkCards({
  written,
  read,
  also = null,
}: {
  written: Array<string | null>;
  read: Array<string | null>;
  /** One more target, which no text names. */
  also?: string | null;
}) {
  const { i18n } = useTranslation();
  const router = useRouter();
  const targets = useLinkTargets().data;
  const readLabels = new Map(linksOf(...read).map(({ target, label }) => [target, label]));

  const linked: Array<{ target: string; label?: string }> = linksOf(...written);
  if (also && !linked.some(({ target }) => target === also)) linked.push({ target: also });
  const cards = linked.flatMap(({ target, label: writtenLabel }) => {
    const thing = linkedThing(target, targets);
    if (!thing) return [];
    const label = writtenLabel ?? thing.title;
    const common = thing.type === COMMON_ITEM ? commonItem(thing.id) : null;
    const name = common ? commonTitle(common, i18n.language) : (readLabels.get(target) ?? label);
    return [{ target, thing, name, original: name === label ? null : label }];
  });
  if (cards.length === 0) return null;

  return (
    <View style={styles.cards}>
      {cards.map(({ target, thing, name, original }) => (
        <Pressable
          key={target}
          accessibilityRole="button"
          onPress={() => router.push(linkHref(thing))}
          style={({ pressed }) => [
            styles.card,
            pressed && { backgroundColor: colors.backgroundAlt },
          ]}
        >
          <ThingPicture thing={thing} size={72} />
          <View style={ui.rowText}>
            <Text style={[styles.name, tallText(name, 18)]}>{name}</Text>
            {original ? <Text style={[type.meta, tallText(original, 15)]}>{original}</Text> : null}
          </View>
          <LineIcon name="next" size={20} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  cards: { gap: 10 },
  card: {
    minHeight: 92,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 10,
    paddingRight: spacing.md,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  name: { fontFamily: fonts.sansBold, fontSize: 18, lineHeight: 24, color: colors.ink },
});
