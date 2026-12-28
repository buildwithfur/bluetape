import type { ImageStyle } from 'expo-image';
import { StyleSheet, View, type StyleProp } from 'react-native';
import type { FamilyTarget } from '../api';
import { usePictures, type Picture } from '../pictures';
import { colors } from '../theme';
import { LineIcon, type LineIconName } from './LineIcon';
import { RecipePhoto } from './RecipePhoto';

const ICONS: Record<string, { icon: LineIconName; color: string }> = {
  item: { icon: 'notes', color: colors.backgroundAlt },
  rule: { icon: 'pin', color: colors.kraft },
  recipe: { icon: 'meals', color: colors.tapeYellow },
};
const BASKET = { icon: 'shopping', color: colors.backgroundAlt } as const;

/** A picture in a frame of its own, or an icon for what has none. */
export function PictureFrame({
  picture,
  kind,
  iconSize = 22,
  style,
}: {
  picture: Picture;
  /** Something to buy when left out. */
  kind?: string;
  iconSize?: number;
  style: StyleProp<ImageStyle>;
}) {
  const { icon, color } = ICONS[kind ?? ''] ?? BASKET;
  return (
    <RecipePhoto
      {...picture}
      style={[styles.frame, style]}
      fallback={
        <View style={[styles.frame, styles.none, { backgroundColor: color }, style]}>
          <LineIcon name={icon} size={iconSize} color={colors.textSecondary} />
        </View>
      }
    />
  );
}

/** The small picture of something that text links to. */
export function ThingPicture({ thing, size }: { thing: FamilyTarget; size: number }) {
  return (
    <PictureFrame
      picture={usePictures().ofThing(thing)}
      kind={thing.type}
      iconSize={Math.round(size * 0.4)}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.22) }}
    />
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: 0 },
  none: { alignItems: 'center', justifyContent: 'center' },
});
