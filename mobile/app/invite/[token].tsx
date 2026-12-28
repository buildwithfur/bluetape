import { AppError } from '@bluetape/core/api';
import { useAuth } from '@clerk/expo';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, StyleSheet, View } from 'react-native';
import { useFamilies, useInvite, useJoinFamily } from '../../src/api';
import { PillButton } from '../../src/components/form';
import { FormScroll } from '../../src/components/FormScroll';
import { KeyboardScreen } from '../../src/components/KeyboardScreen';
import { NOBODY_TAPE, tapeAt } from '../../src/components/people';
import { NameField, SetUpFooter, TitleTape } from '../../src/components/setUp';
import { StateView } from '../../src/components/ui';
import { holdInvite, inviteProblem } from '../../src/invite';
import { spacing } from '../../src/theme';
import { useSetUp } from '../../src/useSetUp';

/** Asks before joining the family an invite is for. Someone new is set up on the same screen. */
export default function InviteScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { token } = useLocalSearchParams<{ token: string }>();
  const invite = useInvite(token);
  const join = useJoinFamily();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // Joining loads everything again, this invite too.
  const [shown, setShown] = useState(invite.data);
  if (invite.data && invite.data !== shown && !busy) setShown(invite.data);
  // Someone already here keeps the name they have.
  const given = shown && !shown.isMember ? shown.displayName : null;
  const setUp = useSetUp(given);
  const families = useFamilies();

  useEffect(() => {
    if (isLoaded) holdInvite(isSignedIn ? null : token);
  }, [isLoaded, isSignedIn, token]);

  if (isLoaded && !isSignedIn) return <Redirect href="/sign-in" />;

  const joinNow = async () => {
    Keyboard.dismiss();
    if (!setUp.check()) return;
    setBusy(true);
    setFailed(false);
    try {
      await setUp.save();
      await join.mutateAsync({ token, displayName: given === null ? undefined : setUp.name.trim() });
      router.replace('/');
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  const problem = invite.isError
    ? inviteProblem(invite.error instanceof AppError ? invite.error : null)
    : null;
  if (problem === 'gone' && !shown) {
    return (
      <KeyboardScreen>
        <View style={styles.middle}>
          <TitleTape title={t('invite.failed.gone')} tape={NOBODY_TAPE} />
        </View>
        <View style={styles.footer}>
          {families.data?.length === 0 ? (
            <PillButton
              tone="accent"
              label={t('invite.useAnother')}
              onPress={() => router.replace({ pathname: '/onboarding', params: { link: '' } })}
            />
          ) : null}
          <PillButton
            tone="outline"
            label={t('action.notNow')}
            onPress={() => router.replace('/')}
          />
        </View>
      </KeyboardScreen>
    );
  }

  const ready = shown && setUp.asks;
  const loadFailed = invite.isError || setUp.profile.isError;

  return (
    <KeyboardScreen>
      {ready ? (
        <FormScroll style={styles.fill} contentStyle={styles.page}>
          <TitleTape
            title={t(shown.isMember ? 'invite.openTitle' : 'invite.joinTitle', {
              family: shown.name,
            })}
            tape={shown.place === null ? undefined : tapeAt(shown.place)}
          />
          <View style={styles.fields}>
            <NameField setUp={setUp} />
          </View>
        </FormScroll>
      ) : (
        <View style={styles.middle}>
          <StateView
            kind={loadFailed ? 'error' : 'loading'}
            message={problem ? t(`invite.failed.${problem}`) : undefined}
            onRetry={() => void Promise.all([invite.refetch(), setUp.profile.refetch()])}
          />
        </View>
      )}
      <SetUpFooter
        setUp={setUp}
        error={failed ? t('invite.joinFailed') : null}
        button={
          ready ? (
            <PillButton
              tone="accent"
              label={t(shown.isMember ? 'invite.open' : 'invite.join')}
              busy={busy}
              onPress={() => void joinNow()}
            />
          ) : null
        }
      >
        <PillButton
          tone="outline"
          label={t('action.notNow')}
          disabled={busy}
          // Someone without a family is sent on from there to starting one.
          onPress={() => router.replace('/')}
        />
      </SetUpFooter>
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  middle: { flex: 1, justifyContent: 'center' },
  page: { gap: spacing.lg, paddingTop: 88, paddingBottom: spacing.md },
  fields: { paddingHorizontal: spacing.page },
  footer: { gap: 10, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
