import type { Page } from '@bluetape/core/contracts';
import { StyleSheet, View } from 'react-native';
import { colors } from '../theme';
import { AuthedImage } from './AuthedImage';
import { LineIcon } from './LineIcon';

type Pictured = Pick<Page, 'photoId' | 'thumbnailPhotoId'>;

/** A note's photo in a list, or a plain square. */
export function NoteThumb({ note, size = 60 }: { note: Pictured; size?: number }) {
  const photoId = note.thumbnailPhotoId ?? note.photoId;
  const box = { width: size, height: size, borderRadius: 14 };
  if (photoId) return <AuthedImage fileId={photoId} style={box} />;
  return (
    <View style={[styles.plain, box]}>
      <LineIcon name="notes" size={size / 2} color={colors.textSecondary} />
    </View>
  );
}

const styles = StyleSheet.create({
  plain: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.backgroundAlt,
  },
});
