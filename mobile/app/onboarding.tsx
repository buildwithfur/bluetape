import { useAuth } from '@clerk/expo';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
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
import { useCreateFamily, useFamilies, useJoinFamily } from '../src/api';
import { colors, hairline, radius, spacing, type } from '../src/theme';

export default function OnboardingScreen() {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const families = useFamilies();
  const createFamily = useCreateFamily();
  const joinFamily = useJoinFamily();
  const [name, setName] = useState('');
  const [invite, setInvite] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!isLoaded) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.textTertiary} />
      </View>
    );
  }
  if (!isSignedIn) return <Redirect href="/sign-in" />;
  if (families.data && families.data.length > 0) return <Redirect href="/" />;

  const create = async () => {
    if (!name.trim()) {
      setError('Give your household a name.');
      return;
    }
    setError(null);
    try {
      await createFamily.mutateAsync(name.trim());
      router.replace('/');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the household.');
    }
  };

  const join = async () => {
    const raw = invite.trim();
    if (!raw) {
      setError('Paste the invite link or code from your household owner.');
      return;
    }
    const token = raw.includes('/invite/') ? raw.split('/invite/').pop()?.split(/[?#]/)[0] ?? raw : raw;
    setError(null);
    try {
      await joinFamily.mutateAsync(token);
      router.replace('/');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not join the household.');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.title}>Set up your household</Text>
          <Text style={styles.context}>
            Create a household and invite your family or helper, or join one you were invited to.
          </Text>

          <View style={styles.card}>
            <Text style={styles.section}>Create a household</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="e.g. Our home"
              placeholderTextColor={colors.textTertiary}
              accessibilityLabel="Household name"
              style={styles.input}
            />
            <Pressable
              accessibilityRole="button"
              disabled={createFamily.isPending}
              onPress={create}
              style={({ pressed }) => [styles.primary, (pressed || createFamily.isPending) && styles.primaryPressed]}
            >
              {createFamily.isPending ? <ActivityIndicator color={colors.textOnAccent} /> : <Text style={styles.primaryText}>Create household</Text>}
            </Pressable>
          </View>

          <View style={styles.divider}><Text style={styles.dividerText}>OR</Text></View>

          <View style={styles.card}>
            <Text style={styles.section}>Join with an invite</Text>
            <TextInput
              value={invite}
              onChangeText={setInvite}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Invite link or code"
              placeholderTextColor={colors.textTertiary}
              accessibilityLabel="Invite link or code"
              style={styles.input}
            />
            <Pressable
              accessibilityRole="button"
              disabled={joinFamily.isPending}
              onPress={join}
              style={({ pressed }) => [styles.secondary, (pressed || joinFamily.isPending) && styles.secondaryPressed]}
            >
              {joinFamily.isPending ? <ActivityIndicator color={colors.ink} /> : <Text style={styles.secondaryText}>Join household</Text>}
            </Pressable>
          </View>

          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {families.isError ? <Text style={styles.error}>Could not load your households. Check your connection and try again.</Text> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.page, gap: spacing.md },
  title: { ...type.largeTitle, fontSize: 32 },
  context: { ...type.body, color: colors.textSecondary, marginBottom: spacing.sm },
  card: { borderWidth: hairline, borderColor: colors.border, borderRadius: radius.sm, padding: spacing.md, gap: spacing.sm, backgroundColor: colors.surface },
  section: { ...type.section },
  input: {
    minHeight: 48, borderRadius: radius.xs, borderWidth: hairline, borderColor: colors.border,
    backgroundColor: colors.surfaceFloating, paddingHorizontal: 12, color: colors.ink,
    fontFamily: type.body.fontFamily, fontSize: 16,
  },
  primary: { minHeight: 48, borderRadius: radius.xs, backgroundColor: colors.orange800, alignItems: 'center', justifyContent: 'center' },
  primaryPressed: { opacity: 0.85 },
  primaryText: { ...type.button, color: colors.textOnAccent },
  secondary: { minHeight: 48, borderRadius: radius.xs, borderWidth: hairline, borderColor: colors.border, backgroundColor: colors.surfaceFloating, alignItems: 'center', justifyContent: 'center' },
  secondaryPressed: { backgroundColor: colors.surfaceActive },
  secondaryText: { ...type.button, color: colors.ink },
  divider: { alignItems: 'center', marginVertical: spacing.xs },
  dividerText: { ...type.meta, color: colors.textTertiary, letterSpacing: 1 },
  error: { ...type.body, color: colors.errorText, fontSize: 14 },
});
