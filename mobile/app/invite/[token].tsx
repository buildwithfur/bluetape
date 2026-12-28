import { useAuth } from '@clerk/expo';
import { AppError } from '@bluetape/core/api';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useInvite, useJoinFamily, useProfile } from '../../src/api';
import { FormError, PillButton } from '../../src/components/form';
import { Tape } from '../../src/components/Tape';
import { StateView, ui } from '../../src/components/ui';
import { inviteProblem } from '../../src/invite';
import { colors, spacing, type } from '../../src/theme';

/** Asks before joining the family an invite is for. */
export default function InviteScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { token } = useLocalSearchParams<{ token: string }>();
  const invite = useInvite(token);
  const join = useJoinFamily();
  const profile = useProfile();

  if (isLoaded && !isSignedIn) return <Redirect href="/sign-in" />;
  if (profile.data === null) {
    return <Redirect href={{ pathname: '/onboarding', params: { invite: token } }} />;
  }

  const joinNow = async () => {
    try {
      await join.mutateAsync(token);
      router.replace('/');
    } catch {
      // The failure shows above the button.
    }
  };
  // Someone without a family is sent on from there to joining one.
  const leave = () => router.replace('/');

  return (
    <SafeAreaView style={ui.screen}>
      <View style={styles.middle}>
        {invite.data ? (
          <Tape color={colors.tapeBlue} size="label">
            <Text accessibilityRole="header" style={styles.title}>
              {t(invite.data.isMember ? 'invite.openTitle' : 'invite.joinTitle', {
                family: invite.data.name,
              })}
            </Text>
          </Tape>
        ) : (
          <StateView
            kind={invite.isPending ? 'loading' : 'error'}
            message={
              invite.isError
                ? t(
                    `invite.failed.${inviteProblem(invite.error instanceof AppError ? invite.error : null)}`,
                  )
                : undefined
            }
            onRetry={() => void invite.refetch()}
          />
        )}
      </View>
      <View style={styles.footer}>
        <FormError message={join.isError ? t('invite.joinFailed') : null} />
        {invite.data ? (
          <PillButton
            tone="accent"
            label={t(
              join.isError ? 'action.retry' : invite.data.isMember ? 'invite.open' : 'invite.join',
            )}
            busy={join.isPending}
            onPress={() => void joinNow()}
          />
        ) : null}
        <PillButton tone="outline" label={t('action.notNow')} onPress={leave} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  middle: { flex: 1, justifyContent: 'center' },
  title: {
    ...type.largeTitle,
    flex: 1,
    paddingVertical: spacing.lg,
    fontSize: 42,
    lineHeight: 48,
    color: colors.textOnAccent,
  },
  footer: { gap: 10, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
