import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Image, StyleSheet, View } from 'react-native';
import { uploadImage } from '../api';
import { colors, spacing } from '../theme';
import { AuthedImage } from './AuthedImage';
import { Group } from './Choices';
import { FormError, SmallButton } from './form';
import { LineIcon } from './LineIcon';

export interface NotePhoto {
  photoId: string;
  thumbnailPhotoId: string | null;
}

async function resizeTo(asset: ImagePicker.ImagePickerAsset, longEdge: number) {
  const ratio = Math.min(1, longEdge / Math.max(asset.width, asset.height));
  const size = {
    width: Math.round(asset.width * ratio),
    height: Math.round(asset.height * ratio),
  };
  const result = await manipulateAsync(asset.uri, ratio < 1 ? [{ resize: size }] : [], {
    compress: 0.82,
    format: SaveFormat.JPEG,
  });
  return result.uri;
}

/** One photo, uploaded as soon as it is taken or chosen. */
export function PhotoField({
  photo,
  onChange,
  onBusy,
}: {
  photo: NotePhoto | null;
  onChange: (photo: NotePhoto | null) => void;
  onBusy: (busy: boolean) => void;
}) {
  const { t } = useTranslation();
  /** The picture on its way up. */
  const [uploading, setUploading] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const upload = async (asset: ImagePicker.ImagePickerAsset) => {
    setUploading(asset.uri);
    setFailed(false);
    onBusy(true);
    try {
      const [full, small] = await Promise.all([resizeTo(asset, 1600), resizeTo(asset, 400)]);
      const [file, thumbnail] = await Promise.all([uploadImage(full), uploadImage(small)]);
      onChange({ photoId: file.fileId, thumbnailPhotoId: thumbnail.fileId });
    } catch {
      setFailed(true);
    }
    setUploading(null);
    onBusy(false);
  };

  const take = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return Alert.alert(t('page.photo.cameraRequired'));
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
    if (result.assets?.[0]) await upload(result.assets[0]);
  };

  const choose = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return Alert.alert(t('page.photo.libraryRequired'));
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (result.assets?.[0]) await upload(result.assets[0]);
  };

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
      )}
      <FormError message={failed ? t('page.photo.uploadFailed') : null} />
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
