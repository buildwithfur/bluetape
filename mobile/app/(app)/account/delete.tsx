import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiClient } from '../../../src/api';
import { useSignOut } from '../../../src/auth';
import { DetailBar } from '../../../src/components/DetailBar';
import { colors, hairline, radius, spacing, type } from '../../../src/theme';

const REMOVED = [
  'Your household memberships and profile settings',
  'Your sign-in identity and active sessions',
  'Your name on shared notes',
];

export default function DeleteAccountScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const signOut = useSignOut();
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = confirmation.trim() === 'DELETE';

  async function handleDelete() {
    if (!matches || busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiClient.delete('/api/v1/account');
      try {
        await signOut();
      } catch {
        // The Clerk identity is already deleted; the local session is invalid.
      }
      router.replace('/sign-in');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('account.deleteFailed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <DetailBar title="Delete account" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.warning}>
          <Ionicons name="warning-outline" size={20} color={colors.errorText} />
          <Text style={styles.warningText}>
            {t('account.deleteWarning')}
          </Text>
        </View>

        <Text style={styles.heading}>Removed</Text>
        {REMOVED.map((item) => (
          <View key={item} style={styles.listRow}>
            <Text style={styles.bullet}>•</Text>
            <Text style={styles.listText}>{item}</Text>
          </View>
        ))}

        <Text style={styles.heading}>{t('account.deleteConfirm')}</Text>
        <TextInput
          value={confirmation}
          onChangeText={setConfirmation}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="DELETE"
          placeholderTextColor={colors.textTertiary}
          accessibilityLabel={t('account.deleteConfirm')}
          style={styles.input}
        />

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete my account permanently"
          disabled={!matches || busy}
          onPress={() => void handleDelete()}
          style={[styles.deleteButton, (!matches || busy) && styles.deleteButtonDisabled]}
        >
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.deleteButtonText}>Delete my account</Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.page, paddingTop: spacing.lg, paddingBottom: spacing.xxl },
  warning: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.errorBg,
    borderRadius: radius.xs,
    padding: 12,
    borderWidth: hairline,
    borderColor: colors.errorAccent,
  },
  warningText: { ...type.body, flex: 1, color: colors.errorText, fontSize: 14, lineHeight: 20 },
  heading: { ...type.section, marginTop: spacing.lg, marginBottom: 6 },
  listRow: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  bullet: { ...type.body, color: colors.textTertiary },
  listText: { ...type.body, flex: 1, fontSize: 15 },
  input: {
    marginTop: spacing.sm,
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
  errorBox: { marginTop: spacing.lg, borderRadius: radius.xs, backgroundColor: colors.errorBg, padding: 12 },
  errorText: { ...type.body, color: colors.errorText, fontSize: 14, lineHeight: 20 },
  deleteButton: { marginTop: spacing.lg, minHeight: 48, borderRadius: radius.xs, backgroundColor: colors.errorText, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  deleteButtonDisabled: { opacity: 0.4 },
  deleteButtonText: { ...type.button, color: '#FFFFFF' },
});
