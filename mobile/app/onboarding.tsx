import { AppError } from '@bluetape/core/api';
import { useAuth } from '@clerk/expo';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, StyleSheet, View } from 'react-native';
import { lookUpInvite, useCreateFamily, useFamilies } from '../src/api';
import { useSignOut } from '../src/auth';
import { FormScreen, LinkButton, PillButton } from '../src/components/form';
import { FormScroll } from '../src/components/FormScroll';
import { KeyboardScreen } from '../src/components/KeyboardScreen';
import { NameField, SetUpPage, StepBar, TextField, TitleTape } from '../src/components/setUp';
import { StateView, ui } from '../src/components/ui';
import { heldInvite, inviteProblem, inviteToken } from '../src/invite';
import { usePhoneData } from '../src/onPhone/store';
import { spacing } from '../src/theme';
import { useSetUp } from '../src/useSetUp';

/** For someone signed in without a family: start one, or join one with a link. */
export default function OnboardingScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const signOut = useSignOut();
  const { isLoaded, isSignedIn } = useAuth();
  const families = useFamilies();
  const hasPhoneData = usePhoneData() !== null;
  const setUp = useSetUp();
  const createFamily = useCreateFamily();
  const [typedFamily, setTypedFamily] = useState<string | null>(null);
  // Open from the start for someone whose link didn't work.
  const params = useLocalSearchParams<{ link?: string }>();
  const [link, setLink] = useState<string | null>(params.link ?? null);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);

  const ownName = setUp.name.trim();
  // Follows the name until it is changed.
  const family = typedFamily ?? (ownName ? t('family.defaultName', { name: ownName }) : '');
  const held = heldInvite();

  if (isLoaded && !isSignedIn) return <Redirect href="/sign-in" />;
  if (isLoaded && held) {
    return <Redirect href={{ pathname: '/invite/[token]', params: { token: held } }} />;
  }
  if (families.data && families.data.length > 0) {
    if (!starting) return <Redirect href="/" />;
    // All of it is theirs, so there is nothing to ask.
    if (hasPhoneData) return <Redirect href={{ pathname: '/bring', params: { all: 'true' } }} />;
    return <Redirect href="/start" />;
  }
  if (families.isError || (setUp.profile.isError && !setUp.asks)) {
    return (
      <FormScreen title={t('family.title')} description={t('auth.loadFamilyFailed')}>
        <PillButton
          label={t('action.retry')}
          busy={families.isFetching || setUp.profile.isFetching}
          onPress={() => void Promise.all([families.refetch(), setUp.profile.refetch()])}
        />
        <LinkButton label={t('action.signOut')} onPress={() => void signOut()} />
      </FormScreen>
    );
  }
  if (!isLoaded || !setUp.asks || (families.isPending && !busy)) {
    return (
      <View style={[ui.screen, styles.centered]}>
        <StateView kind="loading" />
      </View>
    );
  }

  const start = async () => {
    Keyboard.dismiss();
    setChecked(true);
    setError(null);
    if (!setUp.check() || !family.trim()) return;
    setBusy(true);
    setStarting(true);
    try {
      await setUp.save();
      await createFamily.mutateAsync(family.trim());
    } catch {
      setError(t('common.saveFailed'));
      // It may have been made all the same, with only the answer lost.
      await families.refetch();
    }
    setBusy(false);
  };

  const openLink = async () => {
    Keyboard.dismiss();
    if (!link?.trim()) return setError(t('family.inviteRequired'));
    setError(null);
    setBusy(true);
    const token = inviteToken(link);
    try {
      await lookUpInvite(token);
      router.push({ pathname: '/invite/[token]', params: { token } });
    } catch (cause) {
      setError(t(`invite.failed.${inviteProblem(cause instanceof AppError ? cause : null)}`));
    }
    setBusy(false);
  };

  if (link !== null) {
    return (
      <KeyboardScreen>
        <FormScroll style={styles.fill} contentStyle={styles.linkPage}>
          <TitleTape title={t('family.joinWithLink')} />
          <View style={styles.fields}>
            <TextField
              label={t('family.inviteInput')}
              value={link}
              onChangeText={(text) => {
                setLink(text);
                setError(null);
              }}
              onSubmitEditing={() => void openLink()}
              autoFocus
              autoCapitalize="none"
              maxLength={undefined}
              returnKeyType="go"
              error={error}
            />
          </View>
        </FormScroll>
        <View style={styles.footer}>
          <PillButton
            tone="accent"
            label={t('action.next')}
            busy={busy}
            onPress={() => void openLink()}
          />
          <PillButton
            tone="outline"
            label={t('action.back')}
            onPress={() => {
              setLink(null);
              setError(null);
            }}
          />
        </View>
      </KeyboardScreen>
    );
  }

  return (
    <KeyboardScreen>
      <StepBar step={1} />
      <SetUpPage
        setUp={setUp}
        contentStyle={styles.page}
        error={error}
        button={
          <PillButton
            tone="accent"
            label={t('family.create')}
            busy={busy}
            onPress={() => void start()}
          />
        }
        others={
          <>
            <PillButton
              tone="outline"
              label={t('family.joinWithLink')}
              disabled={busy}
              onPress={() => {
                setLink('');
                setError(null);
              }}
            />
            <View style={styles.links}>
              <LinkButton label={t('action.signOut')} onPress={() => void signOut()} />
              <LinkButton
                label={t('account.delete')}
                onPress={() => router.push('/account/delete')}
              />
            </View>
          </>
        }
      >
        <TitleTape title={family.trim() || t('family.title')} />
        <View style={styles.fields}>
          <NameField setUp={setUp} />
          <TextField
            label={t('family.name')}
            value={family}
            onChangeText={setTypedFamily}
            autoCapitalize="words"
            error={checked && !family.trim() ? t('family.nameRequired') : null}
          />
        </View>
      </SetUpPage>
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  centered: { justifyContent: 'center' },
  fill: { flex: 1 },
  page: { gap: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md },
  linkPage: {
    gap: spacing.lg,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.md,
  },
  fields: { gap: 18, paddingHorizontal: spacing.page },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-evenly',
    columnGap: 16,
  },
  footer: {
    gap: 10,
    paddingHorizontal: spacing.page,
    paddingVertical: spacing.sm,
  },
});
