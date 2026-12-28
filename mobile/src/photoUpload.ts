import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import { uploadImage } from './api';

export interface UploadedPhoto {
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

/** Takes or chooses a photo and uploads it. `onDone` may save it: failing there counts as failing. */
export function usePhotoUpload(onDone: (photo: UploadedPhoto) => void | Promise<unknown>) {
  const { t } = useTranslation();
  /** The picture on its way up. */
  const [uploading, setUploading] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const upload = async (asset: ImagePicker.ImagePickerAsset) => {
    setUploading(asset.uri);
    setFailed(false);
    try {
      const [full, small] = await Promise.all([resizeTo(asset, 1600), resizeTo(asset, 400)]);
      const [file, thumbnail] = await Promise.all([uploadImage(full), uploadImage(small)]);
      await onDone({ photoId: file.fileId, thumbnailPhotoId: thumbnail.fileId });
    } catch {
      setFailed(true);
    }
    setUploading(null);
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
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
    });
    if (result.assets?.[0]) await upload(result.assets[0]);
  };

  return { uploading, failed, take, choose };
}
