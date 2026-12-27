import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { uploadImage, useSavePage } from '../../../src/api';
import { DetailBar } from '../../../src/components/DetailBar';
import { Field, FormError, PillButton } from '../../../src/components/form';
import { ui } from '../../../src/components/ui';
import { colors, radius, spacing, type } from '../../../src/theme';

async function resizeTo(uri: string, width: number, height: number, longEdge: number) {
  const ratio = Math.min(1, longEdge / Math.max(width, height));
  const targetWidth = Math.round(width * ratio);
  const targetHeight = Math.round(height * ratio);
  const result = await manipulateAsync(
    uri,
    ratio < 1 ? [{ resize: { width: targetWidth, height: targetHeight } }] : [],
    { compress: 0.82, format: SaveFormat.JPEG },
  );
  return result.uri;
}

function PhotoButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.photoButton}>
      <Text style={styles.photoButtonText}>{label}</Text>
    </Pressable>
  );
}

export default function NewNoteScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const savePage = useSavePage();
  const [title, setTitle] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoIds, setPhotoIds] = useState<{ photoId: string; thumbnailPhotoId: string } | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const acceptAsset = async (asset: ImagePicker.ImagePickerAsset) => {
    setPhotoUri(asset.uri);
    setPhotoIds(null);
    setUploadingPhoto(true);
    setError(null);
    try {
      const [photo, thumbnail] = await Promise.all([
        resizeTo(asset.uri, asset.width, asset.height, 1600),
        resizeTo(asset.uri, asset.width, asset.height, 400),
      ]);
      const [full, thumb] = await Promise.all([uploadImage(photo), uploadImage(thumbnail)]);
      setPhotoIds({ photoId: full.fileId, thumbnailPhotoId: thumb.fileId });
    } catch {
      setPhotoUri(null);
      setError(t('page.photo.uploadFailed'));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const pickFromLibrary = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(t('page.photo.libraryRequired'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      allowsMultipleSelection: false,
    });
    const asset = result.canceled ? null : result.assets[0];
    if (asset) await acceptAsset(asset);
  };

  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(t('page.photo.cameraRequired'));
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
    const asset = result.canceled ? null : result.assets[0];
    if (asset) await acceptAsset(asset);
  };

  const save = async () => {
    const trimmed = title.trim();
    if (!trimmed || uploadingPhoto) return;
    setError(null);
    try {
      await savePage.mutateAsync({
        title: trimmed,
        type: 'item',
        content: '',
        photoId: photoIds?.photoId ?? null,
        thumbnailPhotoId: photoIds?.thumbnailPhotoId ?? null,
      });
      router.back();
    } catch {
      setError(t('common.saveFailed'));
    }
  };

  const canSave = title.trim().length > 0 && !uploadingPhoto;

  return (
    <SafeAreaView style={ui.screen}>
      <KeyboardAvoidingView
        style={ui.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <DetailBar title={t('note.new')} />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Field
            label={t('note.name')}
            value={title}
            onChangeText={setTitle}
            autoFocus
            maxLength={200}
            returnKeyType="done"
          />
          {photoUri ? (
            <View style={styles.photo}>
              <Image
                source={{ uri: photoUri }}
                style={StyleSheet.absoluteFill}
                resizeMode="cover"
                accessibilityLabel={t('note.photo')}
              />
              {uploadingPhoto ? (
                <View style={styles.uploading}>
                  <ActivityIndicator color={colors.ink} />
                </View>
              ) : null}
            </View>
          ) : null}
          <View style={styles.actions}>
            <PhotoButton label={t('page.photo.take')} onPress={() => void takePhoto()} />
            <PhotoButton label={t('page.photo.upload')} onPress={() => void pickFromLibrary()} />
            {photoUri ? (
              <PhotoButton
                label={t('page.photo.remove')}
                onPress={() => {
                  setPhotoUri(null);
                  setPhotoIds(null);
                }}
              />
            ) : null}
          </View>
        </ScrollView>
        <View style={styles.footer}>
          <FormError message={error} />
          <PillButton
            tone="accent"
            label={t('action.save')}
            disabled={!canSave}
            busy={savePage.isPending}
            onPress={() => void save()}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.page, paddingHorizontal: spacing.page, paddingVertical: spacing.md },
  photo: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.backgroundAlt,
  },
  uploading: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  photoButton: {
    minHeight: 46,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.borderStrong,
  },
  photoButtonText: { ...type.button, fontSize: 15, color: colors.ink },
  footer: { gap: spacing.sm, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
