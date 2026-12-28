import { AppError } from '@bluetape/core/api';
import { useAuth, useUser } from '@clerk/expo';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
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
import {
  inviteLink,
  lookUpInvite,
  useCreateFamily,
  useFamilies,
  useProfile,
  useSetUpProfile,
} from '../src/api';
import { useSignOut } from '../src/auth';
import { AgeSwitch } from '../src/components/AgeSwitch';
import { Choices, Group } from '../src/components/Choices';
import { FormError, FormScreen, LinkButton, PillButton } from '../src/components/form';
import { StateView, ui } from '../src/components/ui';
import { inviteProblem, inviteToken } from '../src/invite';
import { fonts, spacing, type } from '../src/theme';
import { closesKeyboard } from '../src/keyboard';

/**
 * For someone signed in without a family: join one, or start one. Someone new
 * also gives a name and agrees to the age rule here, however they signed up.
 */
export default function OnboardingScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const signOut = useSignOut();
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const { invite } = useLocalSearchParams<{ invite?: string }>();
  const families = useFamilies();
  const profile = useProfile();
  const setUp = useSetUpProfile();
  const createFamily = useCreateFamily();
  const [mode, setMode] = useState<'join' | 'start'>('join');
  const [link, setLink] = useState(invite ? inviteLink(invite) : '');
  const [name, setName] = useState('');
  const [typedName, setTypedName] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const joining = mode === 'join';
  const isNew = !profile.data;
  const mustAgree = !profile.data?.ageConfirmed;
  const ownName = typedName ?? user?.firstName ?? '';

  if (isLoaded && !isSignedIn) return <Redirect href="/sign-in" />;
  if (families.data && families.data.length > 0) return <Redirect href="/" />;
  if (families.isError || profile.isError) {
    return (
      <FormScreen title={t('family.yours')} description={t('auth.loadFamilyFailed')}>
        <PillButton
          label={t('action.retry')}
          busy={families.isFetching || profile.isFetching}
          onPress={() => void Promise.all([families.refetch(), profile.refetch()])}
        />
        <LinkButton label={t('action.signOut')} onPress={() => void signOut()} />
      </FormScreen>
    );
  }
  if (!isLoaded || ((families.isPending || profile.isPending) && !busy)) {
    return (
      <View style={[ui.screen, styles.centered]}>
        <StateView kind="loading" />
      </View>
    );
  }

  const saveProfile = async () => {
    if (!mustAgree) return;
    await setUp.mutateAsync({
      ...(isNew ? { displayName: ownName.trim() } : {}),
      locale: i18n.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      ageConfirmed: true,
    });
  };
  const join = async () => {
    const token = inviteToken(link);
    try {
      await lookUpInvite(token);
    } catch (cause) {
      return setError(
        t(`invite.failed.${inviteProblem(cause instanceof AppError ? cause : null)}`),
      );
    }
    try {
      await saveProfile();
      router.push({ pathname: '/invite/[token]', params: { token } });
    } catch {
      setError(t('common.saveFailed'));
    }
  };
  const start = async () => {
    try {
      await saveProfile();
      await createFamily.mutateAsync(name.trim());
      router.replace('/');
    } catch {
      setError(t('common.saveFailed'));
    }
  };
  const field = joining
    ? {
        label: t('family.inviteInput'),
        value: link,
        set: setLink,
        required: t('family.inviteRequired'),
      }
    : { label: t('family.name'), value: name, set: setName, required: t('family.nameRequired') };

  const submit = async () => {
    const fieldIsEmpty = !field.value.trim();
    setError(fieldIsEmpty ? field.required : null);
    setChecked(true);
    if (fieldIsEmpty || (isNew && !ownName.trim())) return;
    if (mustAgree && !agreed) {
      // The switch is last, out of sight on a small phone.
      page.current?.scrollToEnd();
      return;
    }
    setBusy(true);
    await (joining ? join() : start());
    setBusy(false);
  };

  return (
    <SafeAreaView style={ui.screen}>
      <KeyboardAvoidingView
        style={ui.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          ref={page}
          contentContainerStyle={styles.content}
          {...closesKeyboard}
        >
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
          {isNew ? (
            <Group label={t('login.yourName')}>
              <TextInput
                value={ownName}
                onChangeText={setTypedName}
                accessibilityLabel={t('login.yourName')}
                autoCapitalize="words"
                autoComplete="name"
                autoCorrect={false}
                maxLength={100}
                style={[ui.input, styles.input]}
              />
              <FormError message={checked && !ownName.trim() ? t('family.nameRequired') : null} />
            </Group>
          ) : null}
          {mustAgree ? (
            <AgeSwitch value={agreed} onChange={setAgreed} missing={checked && !agreed} />
          ) : null}
        </ScrollView>
        <View style={styles.footer}>
          <PillButton
            tone="accent"
            label={t(joining ? 'invite.join' : 'family.create')}
            busy={busy}
            onPress={() => void submit()}
          />
          <LinkButton label={t('action.signOut')} onPress={() => void signOut()} />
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
