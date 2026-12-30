import type { ImageStyle } from 'expo-image';
import { StyleSheet, View, type StyleProp } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { FamilyTarget } from '../api';
import { ITEM_ICONS } from '../itemIconDrawings';
import { useLargeText } from '../largeText';
import { usePictures, type Picture } from '../pictures';
import { colors } from '../theme';
import { LineIcon, type LineIconName } from './LineIcon';
import { RecipePhoto } from './RecipePhoto';

const ICONS: Record<string, { icon: LineIconName; color: string }> = {
  item: { icon: 'notes', color: colors.backgroundAlt },
  rule: { icon: 'pin', color: colors.kraft },
  recipe: { icon: 'meals', color: colors.tapeYellow },
};

/** A picture in a frame of its own, or a drawing for what has none. */
export function PictureFrame({
  picture,
  kind,
  iconSize,
  style,
}: {
  picture: Picture;
  /** Something to buy when left out. */
  kind?: string;
  /** Fills the frame when left out, if it is something to buy. */
  iconSize?: number;
  style: StyleProp<ImageStyle>;
}) {
  const line = ICONS[kind ?? ''];
  const size = iconSize ?? '100%';
  return (
    <RecipePhoto
      fileId={picture.fileId}
      url={picture.url}
      style={[styles.frame, style]}
      fallback={
        <View
          aria-hidden
          style={[styles.frame, styles.none, line && { backgroundColor: line.color }, style]}
        >
          {line ? (
            <LineIcon name={line.icon} size={iconSize ?? 22} color={colors.textSecondary} />
          ) : (
            <SvgXml
              xml={`<svg viewBox="0 0 60 60">${ITEM_ICONS[picture.icon]}</svg>`}
              width={size}
              height={size}
            />
          )}
        </View>
      }
    />
  );
}

/** The picture in a list row. Very large words need its room. */
export function RowPicture(props: { picture: Picture; style: StyleProp<ImageStyle> }) {
  return useLargeText() ? null : <PictureFrame {...props} />;
}

/** The small picture of something that text links to. */
export function ThingPicture({ thing, size }: { thing: FamilyTarget; size: number }) {
  return (
    <PictureFrame
      picture={usePictures().ofThing(thing)}
      kind={thing.type}
      iconSize={ICONS[thing.type] && Math.round(size * 0.4)}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.22) }}
    />
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: 0 },
  none: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: colors.backgroundAlt,
  },
});
