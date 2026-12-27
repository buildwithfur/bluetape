import { AppError } from '@bluetape/core/api';
import { useAuth } from '@clerk/expo';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { lookUpInvite, useCreateFamily, useFamilies } from '../src/api';
import { useSignOut } from '../src/auth';
import { Choices, Group } from '../src/components/Choices';
import { FormError, FormScreen, LinkButton, PillButton } from '../src/components/form';
import { StateView, ui } from '../src/components/ui';
import { inviteProblem, inviteToken } from '../src/invite';
import { fonts, spacing, type } from '../src/theme';

/** For someone signed in without a family: join one, or start one. */
export default function OnboardingScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const signOut = useSignOut();
  const { isLoaded, isSignedIn } = useAuth();
  const families = useFamilies();
  const createFamily = useCreateFamily();
  const [mode, setMode] = useState<'join' | 'start'>('join');
  const [link, setLink] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const joining = mode === 'join';

  if (isLoaded && !isSignedIn) return <Redirect href="/sign-in" />;
  if (families.data && families.data.length > 0) return <Redirect href="/" />;
  if (families.isError) {
    return (
      <FormScreen title={t('family.yours')} description={t('auth.loadFamilyFailed')}>
        <PillButton
          label={t('action.retry')}
          busy={families.isFetching}
          onPress={() => void families.refetch()}
        />
        <LinkButton label={t('action.signOut')} onPress={() => void signOut()} />
      </FormScreen>
    );
  }
  if (!isLoaded || (families.isPending && !busy)) {
    return (
      <View style={[ui.screen, styles.centered]}>
        <StateView kind="loading" />
      </View>
    );
  }

  const join = async () => {
    const token = inviteToken(link);
    if (!token) return setError(t('family.inviteRequired'));
    try {
      await lookUpInvite(token);
      router.push({ pathname: '/invite/[token]', params: { token } });
    } catch (cause) {
      setError(t(`invite.failed.${inviteProblem(cause instanceof AppError ? cause : null)}`));
    }
  };
  const start = async () => {
    if (!name.trim()) return setError(t('family.nameRequired'));
    try {
      await createFamily.mutateAsync(name.trim());
      router.replace('/');
    } catch {
      setError(t('common.saveFailed'));
    }
  };
  const submit = async () => {
    setError(null);
    setBusy(true);
    await (joining ? join() : start());
    setBusy(false);
  };

  const field = joining
    ? { label: t('family.inviteInput'), value: link, set: setLink }
    : { label: t('family.name'), value: name, set: setName };

  return (
    <SafeAreaView style={ui.screen}>
      <KeyboardAvoidingView
        style={ui.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.title}>
            {t('family.yours')}
          </Text>
          <Choices
            options={[
              { value: 'join', label: t('family.join') },
              { value: 'start', label: t('family.start') },
            ]}
            value={mode}
            onChange={(next) => {
              setMode(next);
              setError(null);
            }}
          />
          <Group label={field.label}>
            <TextInput
              key={mode}
              value={field.value}
              onChangeText={(text) => {
                field.set(text);
                setError(null);
              }}
              onSubmitEditing={() => void submit()}
              accessibilityLabel={field.label}
              autoCapitalize={joining ? 'none' : 'words'}
              autoCorrect={false}
              maxLength={joining ? undefined : 100}
              returnKeyType="go"
              style={[ui.input, styles.input]}
            />
            <FormError message={error} />
          </Group>
        </ScrollView>
        <View style={styles.footer}>
          <PillButton
            tone="accent"
            label={t(joining ? 'invite.join' : 'family.create')}
            busy={busy}
            onPress={() => void submit()}
          />
          <PillButton
            tone="outline"
            label={t('action.signOut')}
            onPress={() => void signOut()}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  centered: { justifyContent: 'center' },
  content: { gap: 22, paddingHorizontal: spacing.page, paddingTop: spacing.xxl },
  title: { ...type.largeTitle, fontSize: 40, lineHeight: 46 },
  input: { minHeight: 54, fontFamily: fonts.sansSemiBold, fontSize: 18 },
  footer: { gap: 10, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
