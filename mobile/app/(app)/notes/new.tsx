import { Ionicons } from '@expo/vector-icons';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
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
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { uploadImage, useCreateNote } from '../../../src/api';
import { PrimaryButton } from '../../../src/components/ui';
import { colors, hairline, radius, spacing, type } from '../../../src/theme';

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

export default function NewNoteScreen() {
  const router = useRouter();
  const createNote = useCreateNote();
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
    } catch (cause) {
      setPhotoUri(null);
      setError(cause instanceof Error ? cause.message : 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const pickFromLibrary = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Photo access needed', 'Allow photo access to attach a photo to this note.');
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
      Alert.alert('Camera access needed', 'Allow camera access to photograph this note.');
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
      await createNote.mutateAsync({
        title: trimmed,
        photoId: photoIds?.photoId ?? null,
        thumbnailPhotoId: photoIds?.thumbnailPhotoId ?? null,
      });
      router.back();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the note.');
    }
  };

  const canSave = title.trim().length > 0 && !uploadingPhoto && !createNote.isPending;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.topBarButton}>
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
          <Text style={styles.topBarTitle}>New note</Text>
          <View style={styles.topBarButton} />
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add a photo"
            onPress={pickFromLibrary}
            style={styles.photoFrame}
          >
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            ) : (
              <View style={styles.photoPlaceholder}>
                <Ionicons name="image-outline" size={26} color={colors.textTertiary} />
                <Text style={styles.photoHint}>Add a photo</Text>
              </View>
            )}
            {uploadingPhoto ? (
              <View style={styles.uploadOverlay}>
                <ActivityIndicator color={colors.ink} />
              </View>
            ) : null}
          </Pressable>

          <View style={styles.photoActions}>
            <Pressable accessibilityRole="button" onPress={takePhoto} style={styles.photoButton}>
              <Ionicons name="camera-outline" size={17} color={colors.ink700} />
              <Text style={styles.photoButtonText}>Camera</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={pickFromLibrary} style={styles.photoButton}>
              <Ionicons name="images-outline" size={17} color={colors.ink700} />
              <Text style={styles.photoButtonText}>Photo library</Text>
            </Pressable>
            {photoUri ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setPhotoUri(null);
                  setPhotoIds(null);
                }}
                style={styles.photoButton}
              >
                <Text style={styles.removePhoto}>Remove</Text>
              </Pressable>
            ) : null}
          </View>

          <Text style={styles.label}>Title</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="What should this note be called?"
            placeholderTextColor={colors.textTertiary}
            autoFocus
            maxLength={200}
            accessibilityLabel="Note title"
            style={styles.titleInput}
          />

          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}

          <PrimaryButton
            label="Save note"
            onPress={save}
            disabled={!canSave}
            loading={createNote.isPending}
            style={styles.save}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  topBar: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.page,
    borderBottomWidth: hairline,
    borderBottomColor: colors.borderSubtle,
  },
  topBarButton: { minWidth: 64, minHeight: 44, justifyContent: 'center' },
  topBarTitle: { ...type.button, color: colors.ink },
  cancel: { ...type.body, color: colors.textSecondary, fontSize: 15 },
  content: { paddingHorizontal: spacing.page, paddingTop: spacing.lg, paddingBottom: spacing.xxl },
  photoFrame: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: radius.md,
    borderWidth: hairline,
    borderColor: colors.border,
    overflow: 'hidden',
    backgroundColor: colors.backgroundAlt,
  },
  photoPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  photoHint: { ...type.meta, color: colors.textTertiary },
  uploadOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(245,242,235,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoActions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
  photoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
  },
  photoButtonText: { ...type.meta, color: colors.ink700, fontSize: 12.5 },
  removePhoto: { ...type.meta, color: colors.errorText, fontSize: 12.5 },
  label: { ...type.section, marginTop: spacing.lg, marginBottom: 6 },
  titleInput: {
    minHeight: 48,
    backgroundColor: colors.surfaceFloating,
    borderWidth: hairline,
    borderColor: colors.border,
    borderRadius: radius.xs,
    paddingHorizontal: 12,
    color: colors.ink,
    fontFamily: type.body.fontFamily,
    fontSize: 16,
  },
  error: { ...type.meta, color: colors.errorText, marginTop: spacing.md },
  save: { marginTop: spacing.lg },
});
