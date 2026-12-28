import { AppError } from '@bluetape/core/api';
import { useAuth } from '@clerk/expo';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, StyleSheet, View } from 'react-native';
import { useInvite, useJoinFamily } from '../../src/api';
import { PillButton } from '../../src/components/form';
import { KeyboardScreen } from '../../src/components/KeyboardScreen';
import { NameField, SetUpPage, TitleTape } from '../../src/components/setUp';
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
  const setUp = useSetUp();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // Joining loads everything again, this invite too.
  const [shown, setShown] = useState(invite.data);
  if (invite.data && invite.data !== shown && !busy) setShown(invite.data);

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
      await join.mutateAsync(token);
      router.replace('/');
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  const ready = shown && setUp.asks;
  const loadFailed = invite.isError || setUp.profile.isError;

  return (
    <KeyboardScreen>
      <SetUpPage
        setUp={setUp}
        contentStyle={ready ? styles.page : styles.middle}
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
        others={
          <PillButton
            tone="outline"
            label={t('action.notNow')}
            disabled={busy}
            // Someone without a family is sent on from there to starting one.
            onPress={() => router.replace('/')}
          />
        }
      >
        {ready ? (
          <>
            <TitleTape
              title={t(shown.isMember ? 'invite.openTitle' : 'invite.joinTitle', {
                family: shown.name,
              })}
            />
            <View style={styles.fields}>
              <NameField setUp={setUp} />
            </View>
          </>
        ) : (
          <StateView
            kind={loadFailed ? 'error' : 'loading'}
            message={
              invite.isError
                ? t(
                    `invite.failed.${inviteProblem(invite.error instanceof AppError ? invite.error : null)}`,
                  )
                : undefined
            }
            onRetry={() => void Promise.all([invite.refetch(), setUp.profile.refetch()])}
          />
        )}
      </SetUpPage>
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  middle: { justifyContent: 'center' },
  page: { gap: spacing.lg, paddingTop: 88, paddingBottom: spacing.md },
  fields: { paddingHorizontal: spacing.page },
});
