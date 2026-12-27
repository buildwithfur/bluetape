import { useAuth } from '@clerk/expo';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useCreateFamily, useFamilies, useJoinFamily } from '../src/api';
import { useSignOut } from '../src/auth';
import { Field, FormError, FormScreen, LinkButton, PillButton } from '../src/components/auth';
import { colors, spacing } from '../src/theme';

/** Accepts a whole invite link or just the code at the end of it. */
function inviteToken(input: string): string {
  const [, token] = input.split('/invite/');
  return token?.split(/[/?#]/)[0] || input;
}

export default function OnboardingScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const signOut = useSignOut();
  const { isLoaded, isSignedIn } = useAuth();
  const families = useFamilies();
  const createFamily = useCreateFamily();
  const joinFamily = useJoinFamily();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [name, setName] = useState('');
  const [invite, setInvite] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (isLoaded && !isSignedIn) return <Redirect href="/sign-in" />;
  if (!isLoaded || families.isPending) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.textTertiary} />
      </View>
    );
  }
  if (families.data && families.data.length > 0) return <Redirect href="/" />;

  const submit = async () => {
    const value = mode === 'create' ? name.trim() : inviteToken(invite.trim());
    if (!value) {
      setError(t(mode === 'create' ? 'family.nameRequired' : 'family.inviteRequired'));
      return;
    }
    setError(null);
    try {
      if (mode === 'create') await createFamily.mutateAsync(value);
      else await joinFamily.mutateAsync(value);
      router.replace('/');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('common.saveFailed'));
    }
  };

  const switchMode = () => {
    setMode(mode === 'create' ? 'join' : 'create');
    setError(null);
  };

  if (families.isError) {
    return (
      <FormScreen title={t('family.setupTitle')} description={t('auth.loadFamilyFailed')}>
        <PillButton
          label={t('action.retry')}
          busy={families.isFetching}
          onPress={() => void families.refetch()}
        />
        <LinkButton label={t('action.signOut')} onPress={() => void signOut()} />
      </FormScreen>
    );
  }

  const busy = createFamily.isPending || joinFamily.isPending;

  return (
    <FormScreen
      title={t(mode === 'create' ? 'family.createTitle' : 'family.join')}
      description={mode === 'create' ? t('family.createDescription') : undefined}
    >
      {mode === 'create' ? (
        <Field
          key="name"
          label={t('family.name')}
          value={name}
          onChangeText={setName}
          onSubmitEditing={submit}
          placeholder={t('family.namePlaceholder')}
          returnKeyType="go"
        />
      ) : (
        <Field
          key="invite"
          label={t('family.inviteInput')}
          value={invite}
          onChangeText={setInvite}
          onSubmitEditing={submit}
          placeholder={t('family.invitePlaceholder')}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="go"
        />
      )}
      <FormError message={error} />
      <View style={styles.actions}>
        <PillButton
          label={t(mode === 'create' ? 'family.create' : 'family.join')}
          busy={busy}
          onPress={submit}
        />
        <LinkButton
          label={t(mode === 'create' ? 'auth.joinInstead' : 'auth.createInstead')}
          onPress={switchMode}
        />
        <LinkButton label={t('action.signOut')} onPress={() => void signOut()} />
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  actions: { gap: 10, marginTop: spacing.sm },
});
