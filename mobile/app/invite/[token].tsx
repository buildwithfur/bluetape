import { AppError } from '@bluetape/core/api';
import { useAuth } from '@clerk/expo';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, StyleSheet, View } from 'react-native';
import { useFamilies, useInvite, useJoinFamily } from '../../src/api';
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
  const families = useFamilies();
  const join = useJoinFamily();
  const setUp = useSetUp();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // The invite itself is looked up without knowing who asks.
  const isMember = Boolean(families.data?.some(({ id }) => id === invite.data?.familyId));
  // Kept while joining, which loads everything again.
  const [shown, setShown] = useState<{ name: string; isMember: boolean } | null>(null);
  if (invite.data && families.data && !busy) {
    const { name } = invite.data;
    if (shown?.name !== name || shown.isMember !== isMember) setShown({ name, isMember });
  }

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
  const loadFailed = invite.isError || families.isError || setUp.profile.isError;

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
            onRetry={() =>
              void Promise.all([invite.refetch(), families.refetch(), setUp.profile.refetch()])
            }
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
