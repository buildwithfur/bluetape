import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { usePhotoUpload, type UploadedPhoto } from '../photoUpload';
import { colors, spacing } from '../theme';
import { AuthedImage } from './AuthedImage';
import { Group } from './Choices';
import { FormError, SmallButton } from './form';
import { LineIcon } from './LineIcon';

export function PhotoButtons({ take, choose }: { take: () => unknown; choose: () => unknown }) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <View style={styles.fill}>
        <SmallButton
          icon={<LineIcon name="camera" />}
          label={t('page.photo.take')}
          onPress={() => void take()}
        />
      </View>
      <View style={styles.fill}>
        <SmallButton label={t('page.photo.choose')} onPress={() => void choose()} />
      </View>
    </View>
  );
}

/** One photo, uploaded as soon as it is taken or chosen. */
export function PhotoField({
  photo,
  onChange,
  onBusy,
}: {
  photo: UploadedPhoto | null;
  onChange: (photo: UploadedPhoto | null) => void;
  onBusy: (busy: boolean) => void;
}) {
  const { t } = useTranslation();
  const upload = usePhotoUpload(onChange);
  const { uploading } = upload;
  useEffect(() => onBusy(uploading !== null), [onBusy, uploading]);

  return (
    <Group label={t('note.photo')}>
      {uploading ? (
        <View style={[styles.photo, styles.busy]}>
          <Image source={{ uri: uploading }} style={[StyleSheet.absoluteFill, styles.faded]} />
          <ActivityIndicator color={colors.ink} />
        </View>
      ) : photo ? (
        <View style={styles.row}>
          <AuthedImage fileId={photo.thumbnailPhotoId ?? photo.photoId} style={styles.photo} />
          <SmallButton label={t('action.remove')} onPress={() => onChange(null)} />
        </View>
      ) : (
        <PhotoButtons take={upload.take} choose={upload.choose} />
      )}
      <FormError message={upload.failed ? t('page.photo.uploadFailed') : null} />
    </Group>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  fill: { flex: 1 },
  photo: { width: 120, height: 84, borderRadius: 14, overflow: 'hidden' },
  busy: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.backgroundAlt },
  faded: { opacity: 0.4 },
});
